package com.lzqlove.jiaowu;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.Arrays;

/** 下载限额、清理与原子发布。 */
public class DownloadWriterTest {

    @Rule public final TemporaryFolder temp = new TemporaryFolder();

    @Test
    public void unknownLengthIsBoundedAndFailureDoesNotReplacePreviousFile() throws IOException {
        DownloadWriter writer = new DownloadWriter(true);
        File dir = temp.newFolder();
        File target = new File(dir, "notice.pdf");
        byte[] exact = {1, 2, 3, 4};
        long batch = writer.generation();
        assertEquals(4, writer.write(batch, target, new ByteArrayInputStream(exact), -1, 4));
        assertThrows(IOException.class, () -> writer.write(batch, target,
                new ByteArrayInputStream(new byte[5]), -1, 4));
        assertThrows(IOException.class, () -> writer.write(batch, target,
                new ByteArrayInputStream(new byte[3]), 4, 4));
        assertThrows(IOException.class, () -> writer.write(batch, target, new InputStream() {
            @Override public int read() throws IOException { throw new IOException("断流"); }
        }, -1, 4));
        assertArrayEquals(exact, Files.readAllBytes(target.toPath()));
        assertArrayEquals(new String[]{"notice.pdf"}, dir.list());
    }

    @Test
    public void clearingBeforeResponseCannotRecreateDirectoryAndLogoutBeforeCommitDropsPartial()
            throws IOException {
        DownloadWriter writer = DownloadWriter.ATTACHMENTS;
        File dir = temp.newFolder();
        File target = new File(dir, "notice.pdf");
        long before = writer.generation();
        assertTrue(writer.clear(dir));
        assertThrows(IOException.class, () -> writer.write(before, target,
                new ByteArrayInputStream(new byte[]{1}), -1));
        assertFalse(dir.exists());

        long current = writer.generation();
        InputStream blocked = new ByteArrayInputStream(new byte[]{1}) {
            @Override public int read(byte[] bytes, int off, int len) {
                int count = super.read(bytes, off, len);
                // 正文已写，流即将关闭；模拟登出后才允许任务提交。
                if (count == -1) AuthCookieStore.invalidate();
                return count;
            }
        };
        assertThrows(IOException.class, () -> writer.write(current, target, blocked, -1));
        assertArrayEquals(new String[0], dir.list());
    }

    @Test
    public void cleanupReportsUnreadableDirectoriesAndPreservesUnrelatedFiles() throws IOException {
        File dir = temp.newFolder();
        File other = new File(dir, "private.dat");
        assertTrue(other.createNewFile());
        assertTrue(new File(dir, "calendar.jpg.part").createNewFile());
        assertTrue(new File(dir, "guide-test.jpg").createNewFile());
        DownloadWriter writer = new DownloadWriter(false);
        assertFalse(writer.clear(other));
        assertTrue(writer.clear(dir));
        assertArrayEquals(new String[]{"private.dat"}, dir.list());
    }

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
