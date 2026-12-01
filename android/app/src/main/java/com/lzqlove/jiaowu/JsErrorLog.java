package com.lzqlove.jiaowu;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/**
 * WebView 内前端错误的本地摘要：只写入应用私有目录，不上传、不联网。
 * 与原生崩溃日志分开存放，反馈页在用户主动勾选诊断信息时一并读取。
 *
 * 摘要由前端构造，这里再做一次脱敏与截断：去掉 URL 查询串 / 片段与控制字符，
 * 避免把可能带 token 的地址写进日志。
 */
public final class JsErrorLog {

    private static final String DIR = "diagnostics";
    private static final String FILE = "last-js-error.txt";
    static final int MAX_FILE_CHARS = 8 * 1024;
    static final int MAX_SUMMARY_CHARS = 1200;
    private static final Pattern URL_SECRET =
            Pattern.compile("(https?://[^\\s)?#]+)[?#][^\\s)]*");
    private static final Pattern CONTROL_CHARS =
            Pattern.compile("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]");

    private JsErrorLog() {
    }

    public static void save(Context context, String summary) {
        String text = sanitize(summary);
        if (text.isEmpty()) return;
        if (text.length() > MAX_FILE_CHARS) text = text.substring(0, MAX_FILE_CHARS);
        File target = file(context);
        File dir = target.getParentFile();
        if (dir == null || (!dir.exists() && !dir.mkdirs())) return;
        try (Writer writer = new OutputStreamWriter(
                new FileOutputStream(target), StandardCharsets.UTF_8)) {
            writer.write(text);
        } catch (IOException ignored) {
            // 写不进去就放弃，不能影响前端错误处理流程
        }
    }

    public static String readSummary(Context context) {
        File target = file(context);
        if (!target.isFile()) return "";
        try (FileInputStream input = new FileInputStream(target)) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[2048];
            int read;
            while ((read = input.read(buffer)) != -1 && output.size() < MAX_FILE_CHARS * 4) {
                output.write(buffer, 0, read);
            }
            return summarize(new String(output.toByteArray(), StandardCharsets.UTF_8));
        } catch (IOException error) {
            return "";
        }
    }

    public static void clear(Context context) {
        File target = file(context);
        if (target.exists()) target.delete();
    }

    private static File file(Context context) {
        return new File(new File(context.getFilesDir(), DIR), FILE);
    }

    /** 纯函数：去控制字符与 URL 查询串，便于 JVM 单测。 */
    static String sanitize(String raw) {
        if (raw == null) return "";
        String text = raw.replace("\r\n", "\n").replace('\r', '\n');
        text = CONTROL_CHARS.matcher(text).replaceAll("");
        text = URL_SECRET.matcher(text).replaceAll("$1");
        return text.trim();
    }

    static String summarize(String text) {
        String value = sanitize(text);
        if (value.length() <= MAX_SUMMARY_CHARS) return value;
        return value.substring(0, MAX_SUMMARY_CHARS).trim() + "\n…";
    }
}
