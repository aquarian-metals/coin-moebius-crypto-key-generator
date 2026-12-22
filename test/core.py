import json
import socket
import subprocess
import time
from decimal import Decimal
from embit.transaction import TransactionOutput
from embit import bip32, bip39, networks, script, psbt

if not __debug__:
    raise RuntimeError("Assertions must run")
NET = networks.NETWORKS["regtest"]


def independent(words):
    assert bip39.mnemonic_is_valid(words)
    return bip32.HDKey.from_seed(
        bip39.mnemonic_to_seed(words), version=NET["xprv"]
    ).derive("m/84h/1h/0h/0")


def get_addr(branch, i):
    return script.p2wpkh(branch.child(i).get_public_key()).address(NET)


def recovery_trial(base, words, packet):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    opts = ["-regtest", "-datadir=" + str(base), "-rpcport=" + str(port)]

    def call(wallet, name, *args):
        argv = ["bitcoin-cli", *opts, "-rpcconnect=127.0.0.1", "-rpcclienttimeout=15"]
        if wallet:
            argv += ["-rpcwallet=" + wallet]
        argv += ["-stdin", name]
        p = subprocess.run(
            argv,
            input="".join(
                (v if isinstance(v, str) else json.dumps(v, separators=(",", ":")))
                + "\n"
                for v in args
            ),
            capture_output=True,
            text=True,
            timeout=22,
        )
        if p.returncode:
            raise RuntimeError(name + " failed")
        try:
            return json.loads(p.stdout, parse_float=Decimal)
        except json.JSONDecodeError:
            return p.stdout.strip()

    def sats(value):
        return int(Decimal(value) * 10**8)

    daemon = subprocess.Popen(
        [
            "bitcoind",
            *opts,
            "-server=1",
            "-rpcbind=127.0.0.1",
            "-rpcallowip=127.0.0.1",
            "-listen=0",
            "-connect=0",
            "-networkactive=0",
            "-discover=0",
            "-dnsseed=0",
            "-fixedseeds=0",
            "-fallbackfee=0.0001",
            "-printtoconsole=0",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    try:
        for _ in range(80):
            if daemon.poll() is not None:
                raise RuntimeError("Daemon stopped")
            try:
                if call(None, "getblockchaininfo")["chain"] == "regtest":
                    break
            except RuntimeError:
                time.sleep(0.04)
        assert call(None, "getblockchaininfo")["chain"] == "regtest"
        assert call(None, "getnetworkinfo")["networkactive"] is False
        print("Regtest, external networking disabled", flush=True)
        call(None, "createwallet", "buyer")
        mine = call("buyer", "getnewaddress")
        call(None, "generatetoaddress", 110, mine)
        assert (
            set(packet) == {"asset", "version", "format", "network", "receive"}
            and packet["asset"] == "BTC"
            and packet["network"] == "regtest"
            and packet["version"] == 1
            and packet["format"] == "p2wpkh"
            and packet["receive"].startswith("tpub")
        )

        def descriptor(branch):
            spec = call(None, "getdescriptorinfo", "wpkh(" + branch + "/*)")
            assert spec["isrange"] and not spec["hasprivatekeys"]
            return spec["descriptor"]

        def watch_only(approved):
            rule = descriptor(approved["receive"])
            addresses = call(None, "deriveaddresses", rule, [0, 1021])
            assert addresses[:2] == [
                get_addr(bip32.HDKey.from_base58(approved["receive"]), i)
                for i in range(2)
            ]
            call(None, "createwallet", "watch", True, True)
            assert not call("watch", "getwalletinfo")["private_keys_enabled"]
            result = call(
                "watch",
                "importdescriptors",
                [
                    {
                        "desc": rule,
                        "active": False,
                        "range": [0, 1021],
                        "timestamp": "now",
                    }
                ],
            )
            assert result[0]["success"]
            for i in (20, 1021):
                call("buyer", "sendtoaddress", addresses[i], "0.00050000")
            call(None, "generatetoaddress", 1, mine)
            coins = call("watch", "listunspent", 1)
            assert len(coins) == 2 and sum(sats(c["amount"]) for c in coins) == 100000
            assert {c["address"] for c in coins} == {addresses[i] for i in (20, 1021)}
            call(None, "unloadwallet", "watch")
            print(
                "PASS public-only watcher saw 50000 sats at positions 21 and 1022. Watcher unloaded"
            )

        watch_only(packet)

        def recover_from_words(backup):
            assert "watch" not in call(None, "listwallets")
            branch = independent(backup)
            pub = branch.to_public()
            rule = descriptor(pub.to_base58())

            def scan(last_index):
                result = call(
                    None,
                    "scantxoutset",
                    "start",
                    [{"desc": rule, "range": [0, last_index]}],
                )
                assert result["success"]
                return result["unspents"]

            assert not scan(19)
            found = scan(1021)
            assert len(found) == 2 and sum(sats(c["amount"]) for c in found) == 100000
            print(
                "PASS independent recovery from words with fixed BIP84 profile. First 20 found 0 sats. First 1022 found 100000 sats"
            )
            by_script = {
                script.p2wpkh(pub.child(i).get_public_key()).data.hex(): i
                for i in range(1022)
            }
            inputs = [{"txid": c["txid"], "vout": c["vout"]} for c in found]
            payout = call("buyer", "getnewaddress")
            proposal = psbt.PSBT.from_string(
                call(None, "createpsbt", inputs, [{payout: 0.00090000}])
            )
            for item, c in zip(proposal.inputs, found):
                item.witness_utxo = TransactionOutput(
                    sats(c["amount"]), script.Script(bytes.fromhex(c["scriptPubKey"]))
                )
            assert not call(None, "finalizepsbt", proposal.to_string())["complete"]
            for c in found:
                assert (
                    proposal.sign_with(branch.child(by_script[c["scriptPubKey"]]).key)
                    == 1
                )
            final = call(None, "finalizepsbt", proposal.to_string())
            assert final["complete"]
            txid = call(None, "sendrawtransaction", final["hex"])
            call(None, "generatetoaddress", 1, mine)
            payment = call("buyer", "gettransaction", txid)
            assert payment["confirmations"] >= 1 and sats(payment["amount"]) == 90000
            assert not scan(1021)
            print(
                "PASS unsigned spend incomplete. Two signatures from recovered wallet. Recipient confirmed 90000 test sats, fee 10000, remaining 0"
            )

        recover_from_words(words)
    finally:
        if daemon.poll() is None:
            daemon.terminate()
            daemon.wait(timeout=20)
