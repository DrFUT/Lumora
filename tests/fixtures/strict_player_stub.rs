// Harmless acceptance fixture. No GUI, media decoding, network, database, or child processes.
// It emits the argv for the parent test and exits. Never a real playback assertion.
fn main() {
    println!("strict-player harmless fixture pid={}", std::process::id());
    for arg in std::env::args().skip(1) {
        println!("arg={arg}");
    }
}
