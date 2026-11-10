use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc::SyncSender,
};
/// A queued main-thread window request must not outlive its receiving operation.
pub fn deliver<T>(
    cancelled: &AtomicBool,
    create: impl FnOnce() -> Result<T, String>,
    cleanup: impl FnOnce(),
    tx: SyncSender<Result<T, String>>,
) {
    if cancelled.load(Ordering::SeqCst) {
        return;
    }
    let result = create();
    if result.is_err() || cancelled.load(Ordering::SeqCst) {
        cleanup();
        let _ = tx.send(Err("native_window_request_cancelled_or_failed".into()));
        return;
    }
    if tx.send(result).is_err() {
        cleanup();
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;
    #[test]
    fn cancelled_queue_never_creates_windows() {
        let cancelled = AtomicBool::new(true);
        let calls = AtomicUsize::new(0);
        let (tx, _rx) = std::sync::mpsc::sync_channel(1);
        deliver(
            &cancelled,
            || {
                calls.fetch_add(1, Ordering::SeqCst);
                Ok(())
            },
            || {},
            tx,
        );
        assert_eq!(calls.load(Ordering::SeqCst), 0);
    }
    #[test]
    fn dropped_receiver_rolls_back_created_windows() {
        let cancelled = AtomicBool::new(false);
        let clean = AtomicUsize::new(0);
        let (tx, rx) = std::sync::mpsc::sync_channel(1);
        drop(rx);
        deliver(
            &cancelled,
            || Ok(()),
            || {
                clean.fetch_add(1, Ordering::SeqCst);
            },
            tx,
        );
        assert_eq!(clean.load(Ordering::SeqCst), 1);
    }
    #[test]
    fn timeout_during_creation_rolls_back() {
        let cancelled = AtomicBool::new(false);
        let clean = AtomicUsize::new(0);
        let (tx, _rx) = std::sync::mpsc::sync_channel(1);
        deliver(
            &cancelled,
            || {
                cancelled.store(true, Ordering::SeqCst);
                Ok(())
            },
            || {
                clean.fetch_add(1, Ordering::SeqCst);
            },
            tx,
        );
        assert_eq!(clean.load(Ordering::SeqCst), 1);
    }
    #[test]
    fn successful_delivery_keeps_windows() {
        let cancelled = AtomicBool::new(false);
        let (tx, rx) = std::sync::mpsc::sync_channel(1);
        deliver(&cancelled, || Ok(7), || panic!("unneeded cleanup"), tx);
        assert_eq!(rx.recv().unwrap().unwrap(), 7);
    }
}

#[cfg(test)]
mod handshake_tests {
    use super::*;
    #[test]
    fn expired_receiver_cannot_accept_a_buffered_window_result() {
        let cancelled = std::sync::Arc::new(AtomicBool::new(false));
        let cleanup = std::sync::Arc::new(AtomicBool::new(false));
        let (tx, rx) = std::sync::mpsc::sync_channel(0);
        let pending = cancelled.clone();
        let cleaned = cleanup.clone();
        let (entered_tx, entered_rx) = std::sync::mpsc::channel();
        let (resume_tx, resume_rx) = std::sync::mpsc::channel();
        let worker = std::thread::spawn(move || {
            deliver(
                &pending,
                || {
                    entered_tx.send(()).unwrap();
                    resume_rx.recv().unwrap();
                    Ok(())
                },
                || cleaned.store(true, Ordering::SeqCst),
                tx,
            )
        });
        entered_rx.recv().unwrap();
        assert!(
            rx.recv_timeout(std::time::Duration::from_millis(1))
                .is_err()
        );
        cancelled.store(true, Ordering::SeqCst);
        drop(rx);
        resume_tx.send(()).unwrap();
        worker.join().unwrap();
        assert!(cleanup.load(Ordering::SeqCst));
    }
}
