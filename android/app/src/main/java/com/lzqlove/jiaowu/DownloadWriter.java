package com.lzqlove.jiaowu;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * 公开资源下载的落盘工具：流式写入并在超过上限时立即停止。
 * 抽成不依赖 Android 运行时的纯类，便于 JVM 单测。
 */
final class DownloadWriter {

    static final long MAX_DOWNLOAD_BYTES = 20L * 1024 * 1024;

    private static final int BUFFER_SIZE = 16 * 1024;

    private DownloadWriter() {}

    /**
     * 把输入流写入输出流，最多写 {@code limit} 字节。
     * 返回实际写入的字节数；输入超过上限时返回 {@code limit + 1}，调用方据此判定超限。
     */
    static long copyUpTo(InputStream input, OutputStream output, long limit) throws IOException {
        byte[] buffer = new byte[BUFFER_SIZE];
        long total = 0;
        int read;
        while ((read = input.read(buffer)) != -1) {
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
