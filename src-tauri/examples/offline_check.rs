#[path = "../src/desktop.rs"]
mod desktop;
use tauri::{webview::PageLoadEvent, Manager};

fn main() {
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(40));
        eprintln!("Desktop check timed out");
        std::process::exit(2);
    });
    desktop::app()
        .setup(|app| {
            desktop::window(app)
                .on_document_title_changed(|view, title| {
                    match title.as_str() {
                        "CM_PASS" => {
                            println!("PASS Dashboard fonts and logo, disposable desktop account, three answers, website directions, public key only and Done");
                            view.app_handle().exit(0);
                        },
                        "CM_STYLE" | "CM_START" | "CM_RANDOM" | "CM_REVIEW" | "CM_ORIGIN" | "CM_HIDDEN" | "CM_POLICY" | "CM_NO_SECURE" => {
                            eprintln!("FAIL {title}");
                            view.app_handle().exit(1);
                        },
                        _ => ()
                    }
                })
                .on_page_load(|view, event| {
                    if event.event() == PageLoadEvent::Finished {
                        view.eval(include_str!("offline_check.js")).unwrap();
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Test window unavailable");
}
