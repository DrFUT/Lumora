# Lumora 1.1.4

This release fixes update checks on Windows systems that use the current user's WinINet system proxy. It enables system-proxy discovery in the Tauri Updater's reqwest 0.13.4 client and retains bounded retries for transient network errors.

HTTPS certificate validation, updater signature verification, and SHA-256 package integrity checks remain enabled.
