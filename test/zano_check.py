import re
from pathlib import Path
from Cryptodome.Hash import keccak
from monero import base58, ed25519

ORDER = 2**252 + 27742317777372353535851937790883648493
WORDS = re.search(
    r"'([a-z ]+)'", (Path(__file__).parent.parent / "src" / "zano-words.ts").read_text()
).group(1).split(" ")
FIRST_WEEK = 1543622400
WEEK = 604800


def digest(data):
    return keccak.new(digest_bits=256, data=data).digest()


def reduced(data):
    return (int.from_bytes(data, "little") % ORDER).to_bytes(32, "little")


def zano_wallet(phrase):
    spots = [WORDS.index(word) for word in phrase.split(" ")]
    size = len(WORDS)
    assert len(spots) == 26 and size == 1626 and spots[24] < 800
    seed = b"".join(
        (
            one + size * ((size - one + two) % size) + size * size * ((size - two + three) % size)
        ).to_bytes(4, "little")
        for one, two, three in zip(spots[0:24:3], spots[1:24:3], spots[2:24:3])
    )
    stamped = (FIRST_WEEK + spots[24] * WEEK).to_bytes(8, "little") + digest(seed)[8:]
    total = int.from_bytes(digest(stamped)[:8], "little") % (size // 2 + 1)
    assert spots[25] == (0 if total == size // 2 else total) * 2
    spend = reduced(seed + digest(seed))
    view = reduced(digest(spend))
    body = (
        "c501"
        + ed25519.public_from_secret_hex(spend.hex())
        + ed25519.public_from_secret_hex(view.hex())
    )
    address = base58.encode(body + digest(bytes.fromhex(body))[:4].hex())
    return {"address": address, "view": view.hex(), "spend": spend.hex()}


assert zano_wallet(" ".join(["six"] * 25 + ["frown"])) == {
    "address": "ZxDachPpH6Wc6PU36Se55dPEWd2SjkZQaNRrbCZJQihw2M5YYfeSsogUncHPCHDkG3XYGviMCXoWrNqvUz6QUJyw13Gemoa6u",
    "view": "a18715058bbd914959c3a735b2022e9ae1d04452bc1fad9e63c53668b7f57907",
    "spend": "f54f61e3b974ad86171ae4944205c7bd0395bd7845899cda8b1fbc5c947bb402",
}
