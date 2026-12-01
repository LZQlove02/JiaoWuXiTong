package com.lzqlove.jiaowu;

/**
 * 静默换票专用入口：必须独立声明为 Activity，系统才会按清单里的 Theme.SsoSilent
 * 判定为透明窗口；activity-alias 会沿用目标 Activity 的主题，换票期间会盖整屏黑窗。
 */
public class SilentSsoLoginActivity extends SsoLoginActivity {
}
