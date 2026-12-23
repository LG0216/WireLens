use std::collections::VecDeque;

/// Fixed-capacity ring buffer designed for high-throughput telemetry ingestion.
/// When full, oldest entries are evicted and counted in `dropped_count`.
#[derive(Debug)]
pub struct RingBuffer<T> {
    buf: VecDeque<T>,
    capacity: usize,
    dropped_count: u64,
}

impl<T> RingBuffer<T> {
    pub fn new(capacity: usize) -> Self {
        assert!(capacity > 0, "RingBuffer capacity must be > 0");
        Self {
            buf: VecDeque::with_capacity(capacity),
            capacity,
            dropped_count: 0,
        }
    }

    pub fn push(&mut self, item: T) {
        if self.buf.len() == self.capacity {
            self.buf.pop_front();
            self.dropped_count += 1;
        }
        self.buf.push_back(item);
    }

    pub fn drain_up_to(&mut self, max_items: usize) -> Vec<T> {
        let count = self.buf.len().min(max_items);
        self.buf.drain(..count).collect()
    }

    pub fn drain_all(&mut self) -> Vec<T> {
        self.buf.drain(..).collect()
    }

    pub fn len(&self) -> usize {
        self.buf.len()
    }

    pub fn is_empty(&self) -> bool {
        self.buf.is_empty()
    }

    pub fn capacity(&self) -> usize {
        self.capacity
    }

    pub fn dropped_count(&self) -> u64 {
        self.dropped_count
    }

    pub fn clear(&mut self) {
        self.buf.clear();
        self.dropped_count = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evicts_oldest_when_full() {
        let mut rb = RingBuffer::new(3);
        rb.push(1);
        rb.push(2);
        rb.push(3);
        rb.push(4);
        rb.push(5);

        assert_eq!(rb.len(), 3);
        assert_eq!(rb.dropped_count(), 2);
        assert_eq!(rb.drain_all(), vec![3, 4, 5]);
        assert!(rb.is_empty());
    }

    #[test]
    fn drain_up_to_respects_limit() {
        let mut rb = RingBuffer::new(5);
        for i in 0..5 {
            rb.push(i);
        }
        assert_eq!(rb.drain_up_to(2), vec![0, 1]);
        assert_eq!(rb.len(), 3);
        assert_eq!(rb.drain_all(), vec![2, 3, 4]);
    }
}
