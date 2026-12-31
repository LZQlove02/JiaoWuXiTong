package com.lzqlove.jiaowu;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;

/**
 * 公开资源和通知附件共用的下载事务。只在创建、提交和清理时持锁，不在锁内等待网络。
 */
final class DownloadWriter {

    static final long MAX_DOWNLOAD_BYTES = 20L * 1024 * 1024;
    private static final long MAX_ATTACHMENT_DIR_BYTES = 50L * 1024 * 1024;
    static final DownloadWriter ATTACHMENTS = new DownloadWriter(true);
    static final DownloadWriter PUBLIC = new DownloadWriter(false);

    private static final int BUFFER_SIZE = 16 * 1024;

    private final boolean attachments;
    private volatile long generation;

    DownloadWriter(boolean attachments) {
        this.attachments = attachments;
    }

    long generation() {
        return generation;
    }

    synchronized void invalidate() {
        generation++;
    }

    void check(long expected) throws IOException {
        if (generation != expected) throw new IOException("下载任务已取消");
    }

    long write(long expected, File target, InputStream input, long declared) throws IOException {
        return write(expected, target, input, declared, MAX_DOWNLOAD_BYTES);
    }

    long write(long expected, File target, InputStream input, long declared, long limit) throws IOException {
        if (declared > limit) throw new IOException("文件超过 20 MB");
        File dir = target.getParentFile();
        File partial = null;
        try {
            FileOutputStream stream;
            synchronized (this) {
                check(expected);
                if (dir == null || (!dir.isDirectory() && !dir.mkdirs())) {
                    throw new IOException("无法创建下载目录");
                }
                // 同目录保证 rename 原子替换；锁内打开，防止清理后又重建同名临时文件。
                partial = File.createTempFile(attachments ? "attachment-" : "public-download-", ".part", dir);
                stream = new FileOutputStream(partial);
            }
            long written;
            try (FileOutputStream output = stream) {
                written = copyUpTo(input, output, limit, this, expected);
            }
            if (written > limit) throw new IOException("文件超过 20 MB");
            if (declared >= 0 && declared != written) throw new IOException("下载不完整");
            synchronized (this) {
                check(expected);
                if (attachments) prune(dir, target, written);
                if (!partial.renameTo(target)) throw new IOException("下载文件保存失败");
                partial = null;
                return written;
            }
        } finally {
            if (partial != null && partial.exists() && !partial.delete() && partial.exists()) {
                throw new IOException("下载临时文件清理失败");
            }
        }
    }

    synchronized boolean clear(File dir) {
        invalidate();
        if (dir == null) return false;
        if (!dir.exists()) return true;
        File[] files = dir.listFiles();
        if (files == null) return false;
        boolean success = true;
        for (File file : files) {
            String name = file.getName();
            if (attachments || name.startsWith("guide-") || name.equals("calendar.jpg")
                    || name.equals("calendar.jpg.part")
                    || (name.startsWith("public-download-") && name.endsWith(".part"))) {
                if (!file.delete() && file.exists()) success = false;
            }
        }
        return success && (!attachments || dir.delete() || !dir.exists());
    }

    // 只统计已提交的其它附件；同名旧文件保留到原子替换成功。
    private static void prune(File dir, File target, long incoming) throws IOException {
        File[] files = dir.listFiles(file -> !file.equals(target) && !file.getName().endsWith(".part"));
        if (files == null) throw new IOException("无法读取附件目录");
        long total = incoming;
        for (File file : files) total += file.length();
        if (total <= MAX_ATTACHMENT_DIR_BYTES) return;
        Arrays.sort(files, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
        for (File file : files) {
            long length = file.length();
            if (file.delete()) total -= length;
            if (total <= MAX_ATTACHMENT_DIR_BYTES) return;
        }
        throw new IOException("附件缓存空间不足");
    }

    /**
     * 把输入流写入输出流，最多写 {@code limit} 字节。
     * 返回实际写入的字节数；输入超过上限时返回 {@code limit + 1}，调用方据此判定超限。
     */
    static long copyUpTo(InputStream input, OutputStream output, long limit) throws IOException {
        return copyUpTo(input, output, limit, null, 0);
    }

    private static long copyUpTo(InputStream input, OutputStream output, long limit,
                                 DownloadWriter writer, long expected) throws IOException {
        byte[] buffer = new byte[BUFFER_SIZE];
        long total = 0;
        int read;
        while ((read = input.read(buffer)) != -1) {
            if (writer != null) writer.check(expected);
            long allowed = limit - total;
            if (allowed <= 0) return limit + 1;
            int chunk = (int) Math.min(read, allowed);
            output.write(buffer, 0, chunk);
            total += chunk;
            if (chunk < read) return limit + 1;
        }
        return total;
    }
}
