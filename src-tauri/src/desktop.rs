use tauri::http::{Method, Request, Response};
use tauri::webview::NewWindowResponse;
use tauri::{WebviewUrl, WebviewWindowBuilder};

const PAGE: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/setup.html"));
const POLICY: &str = include_str!(concat!(env!("OUT_DIR"), "/policy.txt"));
const ENTRY: &str = "cmsetup://localhost/";

fn allowed(url: &str) -> bool {
    url == ENTRY || (cfg!(windows) && url == "https://cmsetup.localhost/")
}

fn respond(request: Request<Vec<u8>>) -> Response<&'static [u8]> {
    let headers = Response::builder()
        .header("Cache-Control", "no-store, no-transform")
        .header("X-Content-Type-Options", "nosniff")
        .header("Referrer-Policy", "no-referrer")
        .header("Content-Security-Policy", POLICY)
        .header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=(self), display-capture=(), payment=(), usb=(), serial=(), hid=()");
    if request.method() == Method::GET && allowed(&request.uri().to_string()) {
        headers
            .header("Content-Type", "text/html; charset=utf-8")
            .body(PAGE)
            .unwrap()
    } else {
        headers.status(404).body(&[][..]).unwrap()
    }
}

pub fn app() -> tauri::Builder<tauri::Wry> {
    tauri::Builder::default().register_uri_scheme_protocol("cmsetup", |_, request| respond(request))
}

pub fn window(app: &tauri::App) -> WebviewWindowBuilder<'_, tauri::Wry, tauri::App> {
    let entry = WebviewUrl::CustomProtocol(ENTRY.parse().unwrap());
    WebviewWindowBuilder::new(app, "setup", entry)
        .title(if cfg!(feature = "mainnet") {
            "Coin Moebius Crypto Key Generator · Real Bitcoin"
        } else {
            "Coin Moebius Crypto Key Generator · Test mode"
        })
        .inner_size(880.0, 850.0)
        .min_inner_size(380.0, 480.0)
        .center()
        .incognito(true)
        .devtools(false)
        .use_https_scheme(true)
        .on_navigation(|url| allowed(url.as_str()))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_only_document_is_the_reviewed_page() {
        let request = Request::get(ENTRY).body(vec![]).unwrap();
        let response = respond(request);
        assert_eq!(response.status(), 200);
        #[cfg(feature = "mainnet")]
        assert!(*response.body() == include_bytes!("../../dist/mainnet/index.html"));
        #[cfg(not(feature = "mainnet"))]
        assert!(*response.body() == include_bytes!("../../dist/index.html"));
        assert!(POLICY.contains("connect-src 'none'"));
        assert!(POLICY.contains("frame-ancestors 'none'"));
        assert_eq!(response.headers()["Content-Security-Policy"], POLICY);
    }

    #[test]
    fn no_other_destinations() {
        for url in [
            "https://example.com/",
            "cmsetup://other/",
            "cmsetup://localhost/?extra",
            "cmsetup://localhost/other",
            "file://localhost/tmp/a",
            "http://127.0.0.1/",
        ] {
            assert!(!allowed(url));
            let response = respond(Request::get(url).body(vec![]).unwrap());
            assert_eq!(response.status(), 404);
            assert!(response.body().is_empty());
        }
        assert!(!allowed("file:///tmp/a"));
        assert!(Request::get("file:///tmp/a")
            .body(Vec::<u8>::new())
            .is_err());
        assert!(!allowed("cmsetup://localhost/#extra"));
        assert!(!allowed("https://cmsetup.localhost/elsewhere"));
        assert_eq!(allowed("https://cmsetup.localhost/"), cfg!(windows));
        assert_eq!(
            respond(Request::post(ENTRY).body(vec![]).unwrap()).status(),
            404
        );
    }
}
