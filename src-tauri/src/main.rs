#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod desktop;

fn main() {
    desktop::app()
        .setup(|app| {
            desktop::window(app).build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Cannot open Bitcoin test setup");
}
