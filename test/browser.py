import json
import os
import subprocess
import sys
import tempfile
import traceback
from importlib.metadata import version
from pathlib import Path
from playwright.sync_api import sync_playwright
from core import independent, get_addr, recovery_trial


def state_empty(page, url):
    assert page.url == url
    assert page.evaluate(
        """async () => !localStorage.length && !sessionStorage.length &&
    !(await indexedDB.databases()).length && !(await caches.keys()).length &&
    !(await navigator.serviceWorker.getRegistrations()).length && !document.cookie &&
    !window.name && !history.state"""
    )
    assert not page.context.cookies()


def fits(page):
    assert page.evaluate(
        """() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.words li, pre, button')].every(el=>el.scrollWidth<=el.clientWidth+1)"""
    )


def backup(page):
    page.locator("#begin").click()
    page.locator("#written").wait_for()
    assert page.locator(".words li").count() == 12
    assert page.locator("#hide").is_disabled()
    assert not page.locator("#record, #address, #allow").count()
    fits(page)
    return " ".join(page.locator(".words li").all_text_contents())


def dismiss(page):
    page.locator("#written").check()
    page.locator("#hide").click()
    page.locator("#address").wait_for()
    assert not page.locator(".words, #record, #allow").count()
    fits(page)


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


def check_address(page, branch):
    field = page.locator("#address")
    submit = page.locator("#compare")
    field.fill("invalid input")
    assert not field.input_value() and submit.is_disabled()
    field.fill(get_addr(branch, 1))
    submit.click()
    assert field.input_value() == "" and page.locator(".error").is_visible()
    assert not page.locator("#record, #allow").count()
    assert "tpub" not in page.locator("#screen").inner_text()

    def paste(value):
        field.evaluate(
            """(field,value)=>{
        const clipboardData=new DataTransfer();
        clipboardData.setData('text/plain',value);
        field.dispatchEvent(new ClipboardEvent('paste',{clipboardData,cancelable:true}));
        }""",
            value,
        )

    paste("invalid input")
    assert not field.input_value() and submit.is_disabled()
    paste(get_addr(branch, 0))
    assert not submit.is_disabled()
    submit.click()
    assert page.locator("#allow").is_visible() and not page.locator("#record").count()
    assert "tpub" not in page.locator("#screen").inner_text()
    fits(page)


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
    response = page.goto(url)
    assert response.status == 200
    page.locator("#begin").wait_for()
    fits(page)
    if os.getenv("BTC_PROOF_DIR") and offline:
        page.screenshot(
            path=Path(os.environ["BTC_PROOF_DIR"]) / f"Bitcoin-test-{width}.png",
            full_page=True,
        )
    ctx.set_offline(offline)
    words = backup(page)
    state_empty(page, url)
    dismiss(page)
    visibility(page, True)
    visibility(page, False)
    branch = independent(words)
    check_address(page, branch)
    state_empty(page, url)
    page.locator("#allow").click()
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
    page.locator("#close").click()
    closed(page)
    state_empty(page, url)
    assert events == ["page"]
    ctx.close()
    print(
        "PASS",
        width,
        "x",
        height,
        "offline" if offline else "connected",
        "setup, independent restore, mismatch, consent, public fields, no extra network requests, logs or saved browser data",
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
    backup(page)
    page.clock.fast_forward(181000)
    closed(page)
    page.locator("#restart").click()
    backup(page)
    dismiss(page)
    visibility(page, True)
    page.clock.fast_forward(601000)
    visibility(page, False)
    closed(page)
    for stage in ["decline", "hide", "export", "timeout"]:
        page.locator("#restart").click()
        branch = independent(backup(page))
        dismiss(page)
        check_address(page, branch)
        if stage == "decline":
            page.locator("#decline").click()
        elif stage == "hide":
            visibility(page, True)
        else:
            page.locator("#allow").click()
            if stage == "timeout":
                page.clock.fast_forward(121000)
            else:
                visibility(page, True)
        closed(page)
    page.locator("#restart").click()
    backup(page)
    page.goto("about:blank")
    page.go_back()
    page.wait_for_selector("#begin, #restart")
    assert not page.locator("input, .words, pre").count()
    page.evaluate(
        "window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))"
    )
    closed(page)
    state_empty(page, url)
    ctx.close()
    print(
        "PASS cancel, restart, visibility events, timeouts, decline, navigation, restored-page event",
        flush=True,
    )


def controls(browser, url):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(url + "#blocked")
    assert not page.locator("#begin").count()
    page.goto(url)
    page.reload()
    page.locator("#begin").wait_for()
    assert (
        page.evaluate(
            "async()=>{try{return (await fetch('/harmless')).status}catch{return 0}}"
        )
        == 0
    )
    page.goto("about:blank")
    page.set_content('<iframe src="' + url + '"></iframe>')
    assert page.frame_locator("iframe").locator("#begin").count() == 0

    def alter(route):
        response = route.fetch()
        original = response.text()
        modified = original.replace("<script>", "<script> ", 1)
        assert modified != original
        route.fulfill(response=response, body=modified)

    page.route(url, alter)
    page.goto(url)
    assert not page.locator("#begin").count()
    assert page.locator("#screen h1").inner_text() == "Setup is unavailable"
    ctx.close()
    print(
        "PASS changed script blocked, harmless request blocked, frame and fragment refused",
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
          terminate(){}
        };
    }""")
    page.locator("#begin").click()
    page.locator("#cancel").click()
    closed(page)
    page.locator("#restart").click()
    page.locator("#begin").click()
    page.evaluate("""() => {
        tasks[0].onmessage({data:null});
        tasks[0].onerror(new Event('error'));
    }""")
    assert page.locator(".skeleton").is_visible()
    page.evaluate("tasks[1].onerror(new Event('error'))")
    closed(page)
    page.locator("#restart").click()
    page.locator("#begin").click()
    page.evaluate("tasks[2].onmessage({data:{words:'invalid'}})")
    closed(page)
    ctx.close()
    print(
        "PASS stale worker events ignored, failed worker and malformed record fail closed",
        flush=True,
    )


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
                const other = new RealWorker(url);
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
        };
    }""")
    branch = independent(backup(page))
    dismiss(page)
    page.locator("#address").fill(get_addr(branch, 0))
    page.locator("#compare").click()
    assert (
        page.locator(".error").is_visible()
        and not page.locator("#allow, #record").count()
    )
    page.locator("#cancel").click()
    closed(page)
    ctx.close()
    print(
        "PASS a backup mixed with another account cannot pass its independent address comparison",
        flush=True,
    )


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
                lifecycle(browser, url)
                controls(browser, url)
                worker_controls(browser, url)
                mismatch_control(browser, url)
            finally:
                browser.close()
    finally:
        if server.poll() is None:
            server.terminate()
        server.wait(timeout=10)
    if "--core" in sys.argv:
        with tempfile.TemporaryDirectory(prefix="btc-generator-") as private:
            recovery_trial(Path(private), *result)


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
