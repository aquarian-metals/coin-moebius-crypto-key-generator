import re
from pathlib import Path
from embit import bip32, bip39, networks, script
from monero.seed import Seed
from playwright.sync_api import sync_playwright

if not __debug__:
    raise RuntimeError("Assertions must run")

def exercise(browser, width):
    net = networks.NETWORKS["main"]
    url = Path("dist/mainnet/index.html").resolve().as_uri()
    ctx = browser.new_context(viewport={"width":width, "height":850}, offline=True)
    page = ctx.new_page()
    events = []
    page.on("request", lambda r: events.append("request") if r.url != url and not r.url.startswith(("blob:", "data:")) else None)
    for event in ("console","pageerror","websocket","popup","download"):
        page.on(event, lambda _: events.append("unexpected"))
    page.goto(url)
    assert not page.locator(".tag").count()
    assert page.title() == "Coin Moebius Crypto Key Generator"
    page.locator("#bitcoin").click()
    page.locator("#begin").click()
    page.locator("#hide").wait_for()
    words = page.locator(".words li").all_text_contents()
    assert len(words)==12 and bip39.mnemonic_is_valid(" ".join(words))
    root = bip32.HDKey.from_seed(bip39.mnemonic_to_seed(" ".join(words)), version=net["xprv"])
    branch = root.derive("m/84h/0h/0h/0").to_public()
    page.locator("#hide").click()
    for _ in range(3):
        n = int(page.locator("#position").inner_text().split("#")[-1])
        choices = page.locator(".choices button")
        choices.nth(choices.all_text_contents().index(words[n-1])).click()
    assert not page.locator(".words, #allow, #record, input").count()
    assert page.locator("#receiving-key").inner_text() == branch.to_base58(version=net["xpub"])
    assert page.locator("#first-address").inner_text() == script.p2wpkh(branch.child(0).get_public_key()).address(net)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator("#done").click()
    assert not page.locator(".words,#first-address,#receiving-key").count()
    assert page.evaluate("!localStorage.length && !sessionStorage.length")
    assert not events
    ctx.close()

def exercise_monero(browser, width):
    url = Path("dist/mainnet/index.html").resolve().as_uri()
    ctx = browser.new_context(viewport={"width":width, "height":850}, offline=True)
    page = ctx.new_page()
    events = []
    page.on("request", lambda r: events.append("request") if r.url != url and not r.url.startswith(("blob:", "data:")) else None)
    for event in ("console","pageerror","websocket","popup","download"):
        page.on(event, lambda _: events.append("unexpected"))
    page.goto(url)
    assert page.locator(".coin").count() == 2
    page.locator("#monero").click()
    assert "25-word legacy seed" in page.locator("#screen").inner_text()
    page.locator("#begin").click()
    page.locator("#hide").wait_for()
    words = page.locator(".words li").all_text_contents()
    assert len(words)==25
    wallet = Seed(" ".join(words))
    assert re.fullmatch(r"Restore date: \d{4}-\d{2}-\d{2}\. .+", page.locator("#restore-date").inner_text())
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator("#hide").click()
    for _ in range(3):
        n = int(page.locator("#position").inner_text().split("#")[-1])
        choices = page.locator(".choices button")
        options = choices.all_text_contents()
        assert len(set(options)) == 3 and sum(option in words for option in options) == 1
        choices.nth(options.index(words[n-1])).click()
    assert not page.locator(".words, #allow, #record, #first-address, input").count()
    address = page.locator("#receiving-key").inner_text()
    assert address == str(wallet.public_address()) and address.startswith("4") and len(address) == 95
    assert page.locator("#view-key").inner_text() == wallet.secret_view_key()
    assert wallet.secret_spend_key() not in page.locator("body").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator("#done").click()
    assert not page.locator(".words,#view-key,#receiving-key").count()
    assert page.evaluate("!localStorage.length && !sessionStorage.length")
    assert not events
    ctx.close()

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome",headless=True)
    try:
        for size in (390,1440):
            exercise(browser,size)
            print("PASS offline Bitcoin backup and address match independent wallet at",size)
            exercise_monero(browser,size)
            print("PASS offline Monero backup, main address and view key match independent wallet at",size)
    finally:
        browser.close()
