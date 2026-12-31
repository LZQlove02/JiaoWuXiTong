package com.lzqlove.jiaowu;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import com.lzqlove.jiaowu.keepalive.SessionKeepAliveStore;

import org.junit.Test;

import java.io.IOException;
import java.util.Arrays;
import java.util.Collections;

public class AuthCookieStoreTest {
    @Test
    public void verificationFollowsOnlyItsOwnCookieRotations() throws IOException {
        long epoch = AuthCookieStore.generation();
        HttpExecutor.CookieHandler candidate = JwxtHttpPlugin.cookieHandler(null, epoch, "sid=B; id=2");
        candidate.onResponseHeaders(Arrays.asList("sid=B2; HttpOnly", "id=; Path=/"));
        assertEquals("sid=B2", candidate.header());
        assertTrue(AuthCookieStore.stageVerification(epoch, candidate.header()));
        assertFalse(AuthCookieStore.acceptsVerification("sid=B"));
        assertTrue(AuthCookieStore.acceptsVerification("sid=B2"));
        AuthCookieStore.invalidate();
        assertFalse(AuthCookieStore.acceptsVerification("sid=B2"));
        assertFalse(AuthCookieStore.stageVerification(epoch, "sid=B2"));
        assertThrows(IOException.class, candidate::header);
    }

    @Test
    public void logoutRejectsOldCookiesAndOldRenewalBeforeAnyDiskAccess() {
        long epoch = AuthCookieStore.generation();
        long renewal = AuthCookieStore.keepAliveGeneration();
        HttpExecutor.CookieHandler cookies = JwxtHttpPlugin.cookieHandler(null, epoch, null);
        AuthCookieStore.invalidate();
        cookies.onResponseHeaders(Collections.singletonList("sid=A"));
        assertThrows(IOException.class, cookies::header);
        assertFalse(SessionKeepAliveStore.isCurrent(null, renewal));
    }

    @Test
    public void disablingKeepAliveCancelsRenewalButNotBusinessRequests() {
        long epoch = AuthCookieStore.generation();
        long renewal = AuthCookieStore.keepAliveGeneration();
        AuthCookieStore.invalidateKeepAlive();
        assertNotEquals(renewal, AuthCookieStore.keepAliveGeneration());
        assertFalse(SessionKeepAliveStore.isCurrent(null, renewal));
        assertEquals(epoch, AuthCookieStore.generation());
    }
}
