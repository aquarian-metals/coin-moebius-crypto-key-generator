import json
import os
import subprocess
import sys
import tempfile
import traceback
from importlib.metadata import version
from pathlib import Path
from Cryptodome.Hash import keccak
from embit import bip32, bip39
from monero.seed import Seed
from playwright.sync_api import expect, sync_playwright
from core import independent, recovery_trial
from zano_check import zano_wallet


def state_empty(page, url):
    assert page.url == url
    assert page.evaluate(
        """async () => !localStorage.length && !sessionStorage.length &&
    !(await indexedDB.databases()).length && !(await caches.keys()).length &&
    (location.protocol==='file:' || !(await navigator.serviceWorker.getRegistrations()).length) &&
    !document.cookie &&
    !window.name && !history.state"""
    )
    assert not page.context.cookies()


def fits(page):
    assert page.evaluate(
        """() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.words li, pre, button')].every(el=>el.scrollWidth<=el.clientWidth+1)"""
    )


def check_copy(page):
    assert page.locator(".tag").inner_text() == "Test mode"
    text = page.locator("#screen").inner_text()
    assert all(old not in text for old in [
        "This is a test.", "You’re in test mode.", "Test complete",
        "Nothing was sent", "3 minutes", "switch apps now", "real money",
        "We couldn’t verify your recovery phrase", "Show payment details"
    ])
    assert page.evaluate(
        """() => !/regtest|disposable|seed generator|bip39|segwit|bcrt1q…/i.test(document.title + " " + document.body.innerText)"""
    )


def check_ethereum_mark(page):
    logo = page.locator("#ethereum .symbol svg")
    assert logo.get_attribute("viewBox") == "-200 -200 2320 2320"
    assert logo.locator("path").evaluate_all(
        "paths => paths.map(path => [getComputedStyle(path).fill, getComputedStyle(path).opacity])"
    ) == [["rgb(0, 0, 0)", opacity] for opacity in ["0.6", "0.45", "0.8", "0.45", "0.8"]]


def select_bitcoin(page):
    assert not page.locator("#begin, .words, #record").count()
    check_copy(page)
    assert page.locator("#bitcoin .symbol svg path").count() == 1
    page.locator("#bitcoin").click()

    assert "12-word recovery phrase" in page.locator("#screen").inner_text()
    assert page.locator("#wallets").inner_text() == "See Bitcoin wallets"
    assert not page.locator(".wallets").is_visible()
    assert "Trust Wallet" not in page.locator("#screen").inner_text()
    assert "pen and paper" not in page.locator("#screen").inner_text()
    check_copy(page)
    assert not page.locator(".words, #record").count()


def backup(page):
    select_bitcoin(page)
    page.locator("#begin").click()
    page.locator("#hide").wait_for()
    check_copy(page)
    assert (
        "Record all 12 words in order" in page.locator("#screen p").first.inner_text()
    )
    assert page.locator(".words li").count() == 12
    assert (
        page.locator("#hide").is_enabled()
        and page.locator("#hide").inner_text() == "Continue"
    )
    assert not page.locator("#record, #address, #allow, input, .choices").count()
    assert not page.locator("canvas").is_visible()
    fits(page)
    return " ".join(page.locator(".words li").all_text_contents())


def answer(page, words, wrong=False):
    positions = set()
    for index in range(3):
        assert (
            page.locator(".question small").inner_text() == f"Question {index+1} of 3"
        )
        assert not page.locator(
            ".words, #record, #allow, #address, input, canvas, #copy"
        ).count()
        position = int(page.locator("#position").inner_text().split("#")[-1])
        assert position not in positions and 1 <= position <= 12
        positions.add(position)
        buttons = page.locator(".choices button")
        options = buttons.all_text_contents()
        assert len(options) == 3 and len(set(options)) == 3
        correct = options.index(words.split(" ")[position - 1])
        fits(page)
        if wrong and index == 0:
            buttons.nth((correct + 1) % 3).click()
            assert page.locator(".error").is_visible()
            assert (
                int(page.locator("#position").inner_text().split("#")[-1]) == position
            )
            assert not page.locator(
                "#check-wallet,#address,#finish,#allow,#record"
            ).count()
        buttons.nth(correct).click()
    assert len(positions) == 3
    assert page.locator("#screen h1").inner_text() == "Review your Bitcoin details"
    assert page.locator("#steps [aria-current]").inner_text() == "Review"
    assert page.locator("#allow").inner_text() == "I agree"
    assert page.locator("#decline").inner_text() == "I don’t agree"
    assert page.locator("#copy-key").is_visible()
    assert not page.locator(".choices, .words, #check-wallet, input, #address, #finish").count()
    assert page.locator("#screen h1 + p.agreement").inner_text() == (
        "I allow Coin Moebius to save my Bitcoin public receiving key to create "
        "a new address for each order and monitor payments."
    )
    assert page.locator("#allow").get_attribute("aria-describedby") == "terms"
    assert page.locator("#terms").bounding_box()["y"] < page.locator("#receiving-key").bounding_box()["y"]
    assert "monitor payments" in page.locator(".agreement").inner_text()
    assert "never keep your recovery phrase or private keys" in page.locator(".privacy").inner_text()
    assert len(page.locator("#receiving-key").inner_text()) == 111
    assert not page.locator("#record").is_visible()
    fits(page)


def decline(page):
    page.locator("#decline").click()
    assert "start setup again" in page.locator("dialog").inner_text()
    page.locator("#leave").click()
    assert page.locator("#screen h1").inner_text() == "Setup canceled"
    assert "Nothing was saved." in page.locator("#screen").inner_text()



def dismiss(page):
    words = " ".join(page.locator(".words li").all_text_contents())
    page.locator("#hide").click()
    answer(page, words, wrong=True)
    check_copy(page)
    fits(page)


def transfer_controls(browser, url):
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
    )
    page = ctx.new_page()
    page.set_default_timeout(5000)
    events = []
    ctx.on(
        "request",
        lambda req: (
            events.append("page" if req.url == url else "unexpected")
            if not req.url.startswith("blob:")
            else None
        ),
    )
    page.on("pageerror", lambda _: events.append("error"))
    page.on("console", lambda _: events.append("console"))
    page.add_init_script("""{
        window.writes=0;
        window.success=false;
        window.mode='denied';
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
          window.writes++;
          window.success=document.querySelector('#receiving-key') ?
            text===document.querySelector('#receiving-key').textContent :
            text===Array.from(document.querySelectorAll('.words li'),li=>li.textContent).join(' ');
          if(window.mode==='denied')throw new Error('denied');
          if(window.mode==='pending')await new Promise(done=>window.done=done);
        }}});
    }""")
    if url.startswith("file:"):
        ctx.set_offline(True)
    page.goto(url)
    if not url.startswith("file:"):
        assert page.evaluate(
            "document.featurePolicy.allowsFeature('clipboard-write') && !document.featurePolicy.allowsFeature('clipboard-read')"
        )
    words = backup(page)
    page.evaluate(
        "document.querySelector('#copy').click();document.querySelector('#phone').click()"
    )
    assert page.evaluate("writes===0")
    assert not page.locator("canvas").is_visible()
    page.locator("#copy").tap()
    assert page.locator(".error").is_visible()
    assert page.locator("#copy").inner_text() == "Copy"
    assert not page.locator("#copy-reminder").is_visible()
    page.locator("#phone").tap()
    assert page.locator("canvas").is_visible()
    assert not page.locator(".phone p").count()
    assert page.locator("canvas").evaluate("el=>el.width===el.height && el.width>128")
    fits(page)
    page.keyboard.press("Escape")
    expect(page.locator("canvas")).to_have_js_property("width", 0)
    page.locator("#phone").tap()
    page.locator("#hide-code").tap()
    expect(page.locator("canvas")).to_have_js_property("width", 0)
    page.evaluate("window.mode='success'")
    page.locator("#copy").tap()
    assert page.evaluate("success && writes===2")
    assert page.locator("#copy").inner_text() == "Copied"
    assert "switch apps" not in page.locator("#screen").inner_text()
    visibility(page, True)
    assert not page.locator(".words,canvas,.choices button").count()
    visibility(page, False)
    visibility(page, True)
    assert not page.locator(".words,.choices button").count()
    visibility(page, False)
    answer(page, words)
    page.evaluate("window.mode='denied'")
    page.locator("#copy-key").tap()
    assert "manually" in page.locator(".error").inner_text()
    page.evaluate("window.mode='success'")
    page.locator("#copy-key").tap()
    assert page.evaluate("window.success")
    assert page.locator("#copy-key").inner_text() == "Copied"
    page.evaluate("window.mode='pending'")
    page.locator("#copy-key").tap()
    decline(page)
    page.evaluate("done()")
    closed(page)
    page.locator("#restart").click()
    backup(page)
    page.evaluate("window.mode='pending'")
    page.locator("#copy").tap()
    page.locator("#cancel").click()
    assert "after you leave" in page.locator("#copy-reminder").inner_text()
    page.evaluate("done()")
    closed(page)
    assert "clipboard" in page.locator("#copy-reminder").inner_text()
    page.locator("#restart").click()
    words = backup(page)
    page.locator("#hide").click()
    position = int(page.locator("#position").inner_text().split("#")[-1])
    buttons = page.locator(".choices button")
    wrong = (buttons.all_text_contents().index(words.split(" ")[position - 1]) + 1) % 3
    for index in [wrong, wrong, (wrong + 1) % 3] * 4:
        buttons.nth(index).tap()
        expect(buttons.nth(index)).to_have_attribute("aria-invalid", "true")
        assert page.locator(".question .error").inner_text() == "Try again."
        assert page.locator(".choices button[aria-invalid]").count() == 1
        assert page.locator(".choices button:enabled").count() == 3
        assert page.locator("#position").inner_text() == f"Select word #{position}"
        assert not page.locator("#restart,#record,#finish,#allow,#address,.words").count()
        expect(buttons.nth(index)).to_be_enabled()
    answer(page, words)
    decline(page)
    closed(page)
    page.locator("#restart").click()
    backup(page)
    page.locator("#phone").tap()
    visibility(page, True)
    closed(page)
    assert not page.locator("canvas").count()
    page.clock.install()
    page.evaluate("window.mode='success'")
    page.locator("#restart").click()
    words = backup(page)
    page.locator("#phone").tap()
    page.clock.fast_forward(3600000)
    assert page.locator(".phone").is_visible()
    page.locator("#hide-code").tap()
    assert " ".join(page.locator(".words li").all_text_contents()) == words
    assert "minutes" not in page.locator("#screen").inner_text()
    page.locator("#copy").tap()
    visibility(page, True)
    visibility(page, False)
    assert not page.locator(".words, canvas").count()
    position = page.locator("#position").inner_text()
    page.clock.fast_forward(3600000)
    assert page.locator("#position").inner_text() == position
    assert "minutes" not in page.locator("#screen").inner_text()
    answer(page, words, wrong=True)
    decline(page)
    closed(page)
    print("PASS mobile backup and quiz remain usable after one simulated hour each, copy and app switch still hide words", flush=True)
    for action in ["continue", "delay", "switch", "exit"]:
        page.locator("#restart").click()
        backup(page)
        page.evaluate("window.mode='pending'")
        page.locator("#copy").tap()
        if action == "continue":
            page.locator("#hide").click()
            page.locator("#cancel").click()
        elif action == "delay":
            page.clock.fast_forward(3600000)
            assert page.locator(".words").is_visible()
            page.locator("#cancel").click()
        elif action == "exit":
            page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))")
        else:
            visibility(page, True)
        page.evaluate("done()")
        closed(page)
        assert "clipboard" in page.locator("#copy-reminder").inner_text()
        assert not page.locator(".words, canvas, .choices, #allow, #record").count()
    assert events == ["page"]
    state_empty(page, url)
    ctx.close()
    print(
        "PASS mobile copy with test clipboard, denied and delayed writes, QR cleanup, app switch, three choices, 12 immediate retries on the same question, finish without sharing",
        flush=True,
    )


def visibility(page, hidden):
    page.evaluate(
        """value => {
    Object.defineProperty(document,'hidden',{value,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    }""",
        hidden,
    )


def closed(page):
    page.locator("#restart").wait_for()
    assert not page.locator("input, .words, #allow, pre").count()
    assert "tpub" not in page.locator("#screen").inner_text()


def happy(browser, url, width, height, offline=True):
    narrow = width < 600
    ctx = browser.new_context(
        viewport={"width": width, "height": height}, is_mobile=narrow, has_touch=narrow
    )
    page = ctx.new_page()
    page.set_default_timeout(5000)
    events = []
    ctx.on(
        "request",
        lambda req: (
            events.append(
                "page"
                if req.url == url
                and req.method == "GET"
                and req.is_navigation_request()
                else "unexpected"
            )
            if not req.url.startswith("blob:")
            else None
        ),
    )
    page.on("websocket", lambda _: events.append("websocket"))
    page.on("console", lambda _: events.append("console"))
    page.on("pageerror", lambda _: events.append("error"))
    page.on("download", lambda _: events.append("download"))
    page.on("popup", lambda _: events.append("popup"))
    local_file = url.startswith("file:")
    if local_file:
        ctx.set_offline(True)
    response = page.goto(url)
    assert response.status == 200
    page.locator("#bitcoin").wait_for()
    fits(page)
    if os.getenv("BTC_PROOF_DIR") and offline and not local_file:
        page.screenshot(
            path=Path(os.environ["BTC_PROOF_DIR"]) / f"Bitcoin-test-{width}.png",
            full_page=True,
        )
    ctx.set_offline(offline)
    assert not page.locator(".credits, .later, footer, #screen details").count()
    assert "Open-source tools" not in page.locator("body").inner_text()
    assert "Which coins are coming next?" not in page.locator("body").inner_text()
    assert page.evaluate("""async () => {
        const fonts = await Promise.all(['700 25px Cinzel', '400 16px Lato', '700 16px Lato', '400 13px "JetBrains Mono"'].map(f => document.fonts.load(f)))
        const face = selector => getComputedStyle(document.querySelector(selector)).fontFamily.split(',')[0].toLowerCase()
        return fonts.every(matches => matches.length && matches.every(f => f.status === 'loaded')) &&
            face('h1') === 'cinzel' && face('#bitcoin') === 'lato' && !!document.querySelector('.brand .coin-logo__node')
    }""")
    assert page.locator("#screen button").count() == 4
    assert page.locator("#monero .symbol svg path").count() == 1
    check_ethereum_mark(page)
    fits(page)
    select_bitcoin(page)
    fits(page)
    if os.getenv("BTC_PROOF_DIR") and offline and not local_file:
        page.screenshot(
            path=Path(os.environ["BTC_PROOF_DIR"]) / f"Bitcoin-wallets-{width}.png",
            full_page=True,
        )
    page.locator("#wallets").click()
    assert page.locator(".wallets").is_visible()
    assert not page.locator(".wallets p").count()
    assert page.locator(".wallets li").all_text_contents() == [
        "Trust Wallet",
        "Exodus",
        "Bitcoin.com Wallet",
        "Blockchain.com",
        "Coinbase Wallet",
        "SafePal",
        "Phantom",
        "MetaMask",
    ]
    fits(page)
    if os.getenv("BTC_PROOF_DIR") and offline and not local_file:
        page.screenshot(
            path=Path(os.environ["BTC_PROOF_DIR"]) / f"Wallet-popup-{width}.png",
            full_page=True,
        )
    page.keyboard.press("Escape")
    assert not page.locator(".wallets").is_visible()
    page.locator("#wallets").click()
    page.locator("#close-wallets").click()
    assert not page.locator(".wallets").is_visible()
    page.locator("#back").click()
    words = backup(page)
    page.emulate_media(media="print")
    assert not page.locator("body").is_visible()
    page.emulate_media(media="screen")
    state_empty(page, url)
    dismiss(page)
    branch = independent(words)
    state_empty(page, url)
    assert page.locator("#receiving-key").inner_text() == branch.to_public().to_base58()
    assert page.locator("#receiving-key").evaluate("el => getComputedStyle(el).fontFamily.toLowerCase().includes('jetbrains mono')")
    assert not page.locator("#record").is_visible()
    check_copy(page)
    page.locator("#screen details summary").click()
    record = json.loads(page.locator("#record").inner_text())
    assert record == {
        "version": 1,
        "network": "regtest",
        "asset": "BTC",
        "format": "p2wpkh",
        "receive": branch.to_public().to_base58(),
    }
    fits(page)
    state_empty(page, url)
    visibility(page, True)
    assert "tpub" not in page.locator("#screen").text_content()
    visibility(page, False)
    assert page.locator("#receiving-key").inner_text() == record["receive"]
    page.evaluate("""() => {
        Object.defineProperty(navigator, 'clipboard', {value: {writeText:async value=>{
          window.correctKey=value===document.querySelector('#receiving-key').textContent
        }}})
    }""")
    page.locator("#copy-key").click()
    assert page.evaluate("window.correctKey")
    assert page.locator("#copy-key").inner_text() == "Copied"
    page.locator("#decline").click()
    assert "start setup again" in page.locator("dialog").inner_text()
    page.locator("#go-back").click()
    assert page.locator("#receiving-key").inner_text() == record["receive"]
    page.locator("#allow").evaluate("button => button.click()")
    assert page.locator("#allow").is_visible()
    page.locator("#allow").click()
    assert page.locator("#screen h1").inner_text() == "Bitcoin setup complete"
    assert "No payment account was connected." in page.locator("#screen").inner_text()
    check_copy(page)
    closed(page)
    state_empty(page, url)
    assert events == ["page"]
    ctx.close()
    print(
        "PASS",
        width,
        "x",
        height,
        (
            "desktop file offline before opening"
            if local_file
            else "Worker offline after load" if offline else "Worker connected"
        ),
        "direct Review, independent restore, exact key copy, technical details, decline and return, explicit consent, no extra network requests, logs or saved browser data",
        flush=True,
    )
    return words, record


def lifecycle(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.clock.install()
    page.goto(url)
    words = backup(page)
    page.locator("#cancel").click()
    closed(page)
    page.locator("#restart").click()
    assert backup(page) != words
    visibility(page, True)
    closed(page)
    page.locator("#restart").click()
    words = backup(page)
    page.clock.fast_forward(3600000)
    assert " ".join(page.locator(".words li").all_text_contents()) == words
    page.locator("#hide").click()
    page.clock.fast_forward(3600000)
    answer(page, words, wrong=True)
    decline(page)
    closed(page)
    print("PASS desktop backup and quiz remain usable after one simulated hour each", flush=True)
    page.locator("#restart").click()
    backup(page)
    dismiss(page)
    page.clock.fast_forward(3600000)
    assert page.locator("#copy-key").is_visible()
    decline(page)
    closed(page)
    page.locator("#restart").click()
    backup(page)
    dismiss(page)
    page.locator("#decline").click()
    page.keyboard.press("Escape")
    assert page.locator("#allow").is_visible()
    assert not page.locator("dialog").is_visible()
    page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))")
    closed(page)
    page.locator("#restart").click()
    backup(page)
    page.goto("about:blank")
    page.go_back()
    page.wait_for_selector("#bitcoin, #restart")
    assert not page.locator("input, .words, pre").count()
    page.evaluate(
        "window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))"
    )
    closed(page)
    state_empty(page, url)
    ctx.close()
    print(
        "PASS cancel, restart, visibility events, unlimited review, decline, navigation, restored-page event",
        flush=True,
    )


def outside_errors(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    words = backup(page)
    page.evaluate(
        """() => {
    window.dispatchEvent(new ErrorEvent('error',{message:'Script error.',filename:'chrome-extension://abc/scripts/inpage.js'}));
    window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection',{promise:Promise.resolve(),
      reason:{stack:'Error: Failed to connect\\n    at Object.connect (chrome-extension://abc/scripts/inpage.js:9:5362)'}}));
    Promise.reject(new Error('Failed to connect'));
    }"""
    )
    page.wait_for_timeout(300)
    assert " ".join(page.locator(".words li").all_text_contents()) == words
    page.evaluate("window.dispatchEvent(new ErrorEvent('error',{filename:location.href}))")
    assert page.locator("#screen h1").inner_text() == "We couldn’t finish setup"
    assert not page.locator(".words").count()
    page.locator("#restart").click()
    backup(page)
    page.evaluate(
        """() => window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection',{promise:Promise.resolve(),
      reason:{stack:'Error\\n    at begin ('+location.href+':1:1)'}}))"""
    )
    assert page.locator("#screen h1").inner_text() == "We couldn’t finish setup"
    assert not page.locator(".words").count()
    state_empty(page, url)
    ctx.close()
    print(
        "PASS errors from browser extensions leave setup open, errors from this page close it",
        flush=True,
    )


def controls(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url + "#blocked")
    assert not page.locator("#bitcoin, #begin").count()
    page.goto(url)
    page.reload()
    page.locator("#bitcoin").wait_for()
    assert (
        page.evaluate(
            "async()=>{try{return (await fetch('/harmless')).status}catch{return 0}}"
        )
        == 0
    )
    page.goto("about:blank")
    page.set_content('<iframe src="' + url + '"></iframe>')
    assert page.frame_locator("iframe").locator("#bitcoin, #begin").count() == 0

    def alter(route):
        response = route.fetch()
        original = response.text()
        modified = original.replace("<script>", "<script> ", 1)
        assert modified != original
        route.fulfill(response=response, body=modified)

    page.route(url, alter)
    page.goto(url)
    assert not page.locator("#bitcoin, #begin").count()
    assert page.locator("#screen h1").inner_text() == "We couldn’t open setup"
    ctx.close()
    print(
        "PASS changed script blocked, harmless request blocked, frame and fragment refused",
        flush=True,
    )


def local_controls(browser, url, desktop):
    ctx = browser.new_context()
    ctx.set_offline(True)
    page = ctx.new_page()
    page.set_default_timeout(5000)
    for suffix in ["?share=1", "#details"]:
        page.goto(desktop.as_uri() + suffix)
        assert not page.locator("#bitcoin, #begin, .words").count()
    with tempfile.TemporaryDirectory(prefix="desktop-integrity-") as tmp:
        changed = Path(tmp) / "changed.html"
        original = desktop.read_bytes()
        changed.write_bytes(original.replace(b"<script>", b"<script> ", 1))
        assert changed.read_bytes() != original
        check = subprocess.run(
            ["node", "tools/release.mjs", str(changed)], capture_output=True
        )
        assert check.returncode == 1 and b"Build check failed" in check.stderr
        page.goto(changed.as_uri())
        assert not page.locator("#bitcoin, #begin, .words").count()
        assert page.locator("#screen h1").inner_text() == "We couldn’t open setup"
    ctx.close()
    for condition in [
        "Object.defineProperty(window,'opener',{value:{}})",
        "window.name='untrusted'",
        "Object.defineProperty(navigator.serviceWorker,'controller',{value:{}})",
        "Object.defineProperty(crypto,'getRandomValues',{value:undefined})",
    ]:
        ctx = browser.new_context()
        page = ctx.new_page()
        page.set_default_timeout(5000)
        page.add_init_script(condition)
        page.goto(url)
        assert not page.locator("#bitcoin, #begin, .words").count()
        assert page.locator("#screen h1").inner_text() == "We couldn’t start setup"
        ctx.close()
    print(
        "PASS offline file changes, query, fragment, opener, named window, existing service worker and missing randomness refused",
        flush=True,
    )


def worker_controls(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    page.evaluate("""() => {
        window.tasks=[];
        window.Worker=class {
          constructor(){window.tasks.push(this)}
          postMessage(profile){this.profile=profile}
          terminate(){}
        };
    }""")
    select_bitcoin(page)
    page.locator("#begin").click()
    page.locator("#cancel").click()
    closed(page)
    page.locator("#restart").click()
    select_bitcoin(page)
    page.locator("#begin").click()
    assert page.evaluate("tasks.map(task => task.profile)") == [
        {"version":1, "asset":"BTC", "network":"regtest", "format":"p2wpkh"}
    ] * 2
    page.evaluate("""() => {
        tasks[0].onmessage({data:null});
        tasks[0].onerror(new Event('error'));
    }""")
    assert page.locator(".skeleton").is_visible()
    page.evaluate("tasks[1].onerror(new Event('error'))")
    closed(page)
    page.locator("#restart").click()
    select_bitcoin(page)
    page.locator("#begin").click()
    page.evaluate("tasks[2].onmessage({data:{words:'invalid'}})")
    closed(page)
    ctx.close()
    print(
        "PASS stale worker events ignored, failed worker and malformed record fail closed",
        flush=True,
    )


def selection_control(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    assert page.locator(".coin").count() == 4
    select_bitcoin(page)
    page.locator("#back").click()
    assert not page.locator(".words, #allow, #record, #receiving-key").count()
    page.evaluate("""() => {
        const RealWorker = window.Worker;
        window.Worker = class extends RealWorker {
            postMessage(profile) {
                super.postMessage({...profile, asset: 'BCH'});
                super.postMessage(profile);
            }
        };
    }""")
    select_bitcoin(page)
    page.locator("#begin").click()
    closed(page)
    assert not page.locator(".words, #allow, #record, #receiving-key").count()
    ctx.close()
    print("PASS changing coin clears setup and a mismatched request closes the real worker", flush=True)


def receipt_control(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    page.evaluate("""() => {
        const RealWorker = window.Worker;
        window.Worker = class extends RealWorker {
            postMessage(data) {
                super.postMessage(data.words ? {...data, first: 'changed'} : data);
            }
        };
    }""")
    select_bitcoin(page)
    page.locator("#begin").click()
    closed(page)
    assert not page.locator(".words, #allow, #record, #receiving-key").count()
    ctx.close()
    print("PASS changed backup receipt refused before display", flush=True)


def mismatch_control(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    page.evaluate("""() => {
        const RealWorker = window.Worker;
        window.Worker = class extends RealWorker {
            constructor(url) {
                super(url);
                const other = this.other = new RealWorker(url);
                const message = worker => new Promise(resolve=>
                    worker.addEventListener('message',event=>{
                        event.stopImmediatePropagation();
                        resolve(event.data);
                    },{once:true}));
                Promise.all([message(this),message(other)]).then(([a,b])=>{
                    other.terminate();
                    this.dispatchEvent(new MessageEvent('message',{data:{...a,words:b.words}}));
                });
            }
            postMessage(profile) {
                super.postMessage(profile);
                this.other.postMessage(profile);
            }
        };
    }""")
    select_bitcoin(page)
    page.locator("#begin").click()
    closed(page)
    assert not page.locator(".words, #allow, #record, #receiving-key").count()
    ctx.close()
    print(
        "PASS rejected a synthetic worker event mixing two accounts before showing any words",
        flush=True,
    )


def monero_account(browser, url, width, height):
    ctx = browser.new_context(viewport={"width": width, "height": height})
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    page.locator("#monero").click()
    text = page.locator("#screen").inner_text()
    assert "Set up Monero payments" in text and "25-word recovery phrase" in text
    assert page.locator("#wallets").inner_text() == "See Monero wallets"
    page.locator("#wallets").click()
    assert page.locator(".wallets li").all_text_contents() == [
        "Cake Wallet",
        "Monero GUI Wallet",
        "Feather Wallet",
    ]
    page.locator("#close-wallets").click()
    page.locator("#begin").click()
    page.locator("#hide").wait_for()
    check_copy(page)
    assert "Record all 25 words in order" in page.locator("#screen p").first.inner_text()
    words = page.locator(".words li").all_text_contents()
    assert len(words) == 25 and words[24] in words[:24]
    assert page.locator("#restore-date").inner_text().startswith("Restore date: 20")
    fits(page)
    wallet = Seed(" ".join(words))
    page.locator("#hide").click()
    for _ in range(3):
        position = int(page.locator("#position").inner_text().split("#")[-1])
        assert 1 <= position <= 25
        buttons = page.locator(".choices button")
        options = buttons.all_text_contents()
        assert len(set(options)) == 3 and sum(option in words for option in options) == 1
        fits(page)
        buttons.nth(options.index(words[position - 1])).click()
    assert page.locator("#screen h1").inner_text() == "Review your Monero details"
    assert page.locator("#terms").inner_text() == (
        "I allow Coin Moebius to save my Monero main address and private view key "
        "to create a new address for each order and monitor payments."
    )
    address = page.locator("#receiving-key").inner_text()
    view = page.locator("#view-key").inner_text()
    assert address == str(wallet.public_address(net="stage")) and address.startswith("5")
    assert view == wallet.secret_view_key()
    assert page.locator("#copy-key").is_visible() and page.locator("#copy-view").is_visible()
    assert not page.locator(".words, #first-address").count()
    page.locator("#screen details summary").click()
    record = json.loads(page.locator("#record").inner_text())
    assert record == {
        "version": 1,
        "asset": "XMR",
        "network": "stagenet",
        "format": "subaddress",
        "receive": address,
        "view": view,
    }
    body = page.locator("body").inner_text()
    assert wallet.secret_spend_key() not in body and words[0] + " " + words[1] not in body
    fits(page)
    visibility(page, True)
    assert not page.locator("#view-key").inner_text() and not page.locator("#receiving-key").inner_text()
    visibility(page, False)
    assert page.locator("#view-key").inner_text() == view
    page.locator("#allow").click()
    assert page.locator("#screen h1").inner_text() == "Monero setup complete"
    assert not page.locator("#view-key, #receiving-key, #record, .words").count()
    state_empty(page, url)
    ctx.close()
    print("PASS Monero test account matches an independent wallet at", width)


def first_ethereum_address(words):
    root = bip32.HDKey.from_seed(bip39.mnemonic_to_seed(words))
    point = root.derive("m/44h/60h/0h/0/0").key.get_public_key()
    point.compressed = False
    digits = keccak.new(digest_bits=256, data=point.sec()[1:]).hexdigest()[24:]
    mark = keccak.new(digest_bits=256, data=digits.encode()).hexdigest()
    return "0x" + "".join(
        digit.upper() if int(sign, 16) >= 8 else digit for digit, sign in zip(digits, mark)
    )


def ethereum_account(browser, url, width, height):
    assert first_ethereum_address(
        "test test test test test test test test test test test junk"
    ) == "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
    ctx = browser.new_context(viewport={"width": width, "height": height})
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    check_ethereum_mark(page)
    page.locator("#ethereum").click()
    text = page.locator("#screen").inner_text()
    assert "Set up Ethereum payments" in text and "12-word recovery phrase" in text
    assert page.locator("#wallets").inner_text() == "See Ethereum wallets"
    page.locator("#wallets").click()
    assert page.locator(".wallets li").all_text_contents() == [
        "MetaMask",
        "Trust Wallet",
        "Exodus",
        "Phantom",
    ]
    page.locator("#close-wallets").click()
    page.locator("#begin").click()
    page.locator("#hide").wait_for()
    check_copy(page)
    assert "Record all 12 words in order" in page.locator("#screen p").first.inner_text()
    words = page.locator(".words li").all_text_contents()
    assert len(words) == 12
    assert not page.locator("#restore-date").count()
    fits(page)
    expected = first_ethereum_address(" ".join(words))
    page.locator("#hide").click()
    for _ in range(3):
        position = int(page.locator("#position").inner_text().split("#")[-1])
        assert 1 <= position <= 12
        buttons = page.locator(".choices button")
        options = buttons.all_text_contents()
        assert len(set(options)) == 3 and sum(option in words for option in options) == 1
        fits(page)
        buttons.nth(options.index(words[position - 1])).click()
    assert page.locator("#screen h1").inner_text() == "Review your Ethereum details"
    assert page.locator("#terms").inner_text() == (
        "I allow Coin Moebius to save my Ethereum receiving address to monitor payments."
    )
    address = page.locator("#receiving-key").inner_text()
    assert address == expected and address.startswith("0x") and len(address) == 42
    assert page.locator("#copy-key").is_visible()
    assert not page.locator(".words, #first-address, #view-key").count()
    page.locator("#screen details summary").click()
    record = json.loads(page.locator("#record").inner_text())
    assert record == {
        "version": 1,
        "asset": "ETH",
        "network": "sepolia",
        "format": "account",
        "receive": address,
    }
    body = page.locator("body").inner_text()
    assert words[0] + " " + words[1] not in body
    fits(page)
    visibility(page, True)
    assert not page.locator("#receiving-key").inner_text()
    visibility(page, False)
    assert page.locator("#receiving-key").inner_text() == address
    page.locator("#allow").click()
    assert page.locator("#screen h1").inner_text() == "Ethereum setup complete"
    assert not page.locator("#receiving-key, #record, .words").count()
    state_empty(page, url)
    ctx.close()
    print("PASS Ethereum test account matches an independent wallet at", width)


def check_zano_mark(page):
    logo = page.locator("#zano .symbol svg")
    assert logo.get_attribute("viewBox") == "0 0 512 512"
    assert logo.locator("circle").evaluate("circle => getComputedStyle(circle).fill") == "rgb(16, 21, 58)"
    assert logo.locator("path").count() == 6
    assert "rgb(255, 255, 255)" not in logo.locator("stop").evaluate_all(
        "stops => stops.map(stop => getComputedStyle(stop).stopColor)"
    )


def zano_account(browser, url, width, height):
    ctx = browser.new_context(viewport={"width": width, "height": height})
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url)
    check_zano_mark(page)
    page.locator("#zano").click()
    text = page.locator("#screen").inner_text()
    assert "Set up Zano payments" in text and "26-word recovery phrase" in text
    assert page.locator("#wallets").inner_text() == "See Zano wallets"
    page.locator("#wallets").click()
    assert page.locator(".wallets li").all_text_contents() == [
        "Zano Wallet",
        "Edge Wallet",
        "Freedom Wallet",
    ]
    page.locator("#close-wallets").click()
    page.locator("#begin").click()
    page.locator("#hide").wait_for()
    check_copy(page)
    assert "Record all 26 words in order" in page.locator("#screen p").first.inner_text()
    words = page.locator(".words li").all_text_contents()
    assert len(words) == 26
    assert not page.locator("#restore-date").count()
    fits(page)
    wallet = zano_wallet(" ".join(words))
    page.locator("#hide").click()
    for _ in range(3):
        position = int(page.locator("#position").inner_text().split("#")[-1])
        assert 1 <= position <= 26
        buttons = page.locator(".choices button")
        options = buttons.all_text_contents()
        assert len(set(options)) == 3 and words[position - 1] in options
        fits(page)
        buttons.nth(options.index(words[position - 1])).click()
    assert page.locator("#screen h1").inner_text() == "Review your Zano details"
    assert page.locator("#terms").inner_text() == (
        "I allow Coin Moebius to save my Zano address and private view key "
        "to create a payment address for each order and monitor payments."
    )
    address = page.locator("#receiving-key").inner_text()
    view = page.locator("#view-key").inner_text()
    assert address == wallet["address"] and address.startswith("Zx") and len(address) == 97
    assert view == wallet["view"]
    assert page.locator("#copy-key").is_visible() and page.locator("#copy-view").is_visible()
    assert not page.locator(".words, #first-address").count()
    page.locator("#screen details summary").click()
    record = json.loads(page.locator("#record").inner_text())
    assert record == {
        "version": 1,
        "asset": "ZANO",
        "network": "testnet",
        "format": "integrated",
        "receive": address,
        "view": view,
    }
    body = page.locator("body").inner_text()
    assert wallet["spend"] not in body and " ".join(words[:3]) not in body
    fits(page)
    visibility(page, True)
    assert not page.locator("#view-key").inner_text() and not page.locator("#receiving-key").inner_text()
    visibility(page, False)
    assert page.locator("#view-key").inner_text() == view
    page.locator("#allow").click()
    assert page.locator("#screen h1").inner_text() == "Zano setup complete"
    assert not page.locator("#view-key, #receiving-key, #record, .words").count()
    state_empty(page, url)
    ctx.close()
    print("PASS Zano test account matches an independent wallet at", width)


def run():
    server = subprocess.Popen(
        ["node", "tools/serve.mjs", "--ephemeral"], stdout=subprocess.PIPE, text=True
    )
    try:
        url = server.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:") and url.endswith("/")
        with sync_playwright() as engine:
            browser = engine.chromium.launch(channel="chrome", headless=True)
            try:
                print(
                    "Chrome",
                    browser.version,
                    "Playwright",
                    version("playwright"),
                    "embit",
                    version("embit"),
                    flush=True,
                )
                result = happy(browser, url, 1280, 900)
                happy(browser, url, 390, 844)
                happy(browser, url, 1280, 900, offline=False)
                desktop = Path(
                    os.environ.get("BTC_DESKTOP", "dist/index.html")
                ).resolve()
                assert desktop.read_bytes() == Path("dist/index.html").read_bytes()
                offline_url = desktop.as_uri()
                desktop_result = happy(browser, offline_url, 1280, 900)
                assert result[1] != desktop_result[1]
                transfer_controls(browser, url)
                transfer_controls(browser, offline_url)
                lifecycle(browser, url)
                outside_errors(browser, url)
                controls(browser, url)
                local_controls(browser, url, desktop)
                worker_controls(browser, url)
                selection_control(browser, url)
                receipt_control(browser, url)
                mismatch_control(browser, url)
                monero_account(browser, url, 1280, 900)
                monero_account(browser, url, 390, 844)
                ethereum_account(browser, url, 1280, 900)
                ethereum_account(browser, url, 390, 844)
                zano_account(browser, url, 1280, 900)
                zano_account(browser, url, 390, 844)
            finally:
                browser.close()
    finally:
        if server.poll() is None:
            server.terminate()
        server.wait(timeout=10)
    if "--core" in sys.argv:
        with tempfile.TemporaryDirectory(prefix="btc-generator-") as private:
            recovery_trial(Path(private), *result)
        with tempfile.TemporaryDirectory(prefix="btc-desktop-") as private:
            recovery_trial(Path(private), *desktop_result)


if __name__ == "__main__":
    try:
        run()
    except Exception as error:
        print(
            "FAIL",
            type(error).__name__,
            [
                (Path(frame.filename).name, frame.lineno, frame.name)
                for frame in traceback.extract_tb(error.__traceback__)
                if Path(frame.filename).name in ("browser.py", "core.py")
            ],
        )
        sys.exit(1)
