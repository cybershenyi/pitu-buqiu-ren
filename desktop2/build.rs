fn main() {
    #[cfg(target_os = "macos")]
    {
        println!("cargo:rerun-if-changed=src/drag.m");
        println!("cargo:rerun-if-changed=src/system_fonts.m");
        cc::Build::new()
            .file("src/drag.m")
            .file("src/system_fonts.m")
            .flag("-fobjc-arc")
            .compile("pitu_drag");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=CoreText");
    }
    tauri_build::build()
}
