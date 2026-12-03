package com.lzqlove.jiaowu;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;

/** 公开资源下载的上限与流式写入行为。 */
public class DownloadWriterTest {

    @Test
    public void writesOnlyUpToLimitAndReportsOverflow() throws IOException {
        byte[] data = new byte[50_000];
        for (int index = 0; index < data.length; index += 1) data[index] = (byte) index;
        ByteArrayOutputStream output = new ByteArrayOutputStream();

        long written = DownloadWriter.copyUpTo(
                new ByteArrayInputStream(data), output, 1024);

        // 输入超过上限：返回 limit + 1，磁盘上只有 limit 字节
        assertEquals(1025, written);
        assertArrayEquals(Arrays.copyOf(data, 1024), output.toByteArray());
    }

    @Test
    public void writesLessThanLimitCompletely() throws IOException {
        byte[] data = {1, 2, 3, 4, 5};
        ByteArrayOutputStream output = new ByteArrayOutputStream();

        long written = DownloadWriter.copyUpTo(
                new ByteArrayInputStream(data), output, 100);

        assertEquals(5, written);
        assertArrayEquals(data, output.toByteArray());
    }

    @Test
    public void stopsReadingOnceLimitIsReached() throws IOException {
        // 超限后不再继续读源：避免为了发现超限而把整个大响应读完
        byte[] data = new byte[70_000];
        CountingInputStream input = new CountingInputStream(data);
        ByteArrayOutputStream output = new ByteArrayOutputStream();

        long written = DownloadWriter.copyUpTo(input, output, 20_000);

        assertEquals(20_001, written);
        assertEquals(20_000, output.size());
        // 两个缓冲区（2 × 16 KiB）后就停下，没有把 70,000 字节读完
        assertEquals(2 * 16 * 1024, input.bytesRead);
    }

    @Test
    public void emptyInputWritesNothing() throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        long written = DownloadWriter.copyUpTo(
                new ByteArrayInputStream(new byte[0]), output, 10);
        assertEquals(0, written);
        assertEquals(0, output.size());
    }

    private static final class CountingInputStream extends InputStream {
        private final ByteArrayInputStream delegate;
        long bytesRead;

        CountingInputStream(byte[] data) {
            delegate = new ByteArrayInputStream(data);
        }

        @Override
        public int read() {
            int value = delegate.read();
            if (value >= 0) bytesRead += 1;
            return value;
        }
    }
}
