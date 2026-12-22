package com.bandwith.app;

import java.util.Arrays;

/**
 * Which notices leave the shade when the server says the icon's number went
 * down (migration 309): what was opened, deleted or withdrawn on another
 * device, and the chats read there. With nothing left unread, all of them.
 */
public final class PushShade {
    static final String NOTICE = "bw_notification_id";
    static final String CHAT = "bw_chat_id";

    private PushShade() {}

    /** Every notice goes: nothing is unread any more. */
    public static boolean all(String number) {
        return "0".equals(number);
    }

    /** Does this notice go? `gone` and `goneChats` are ids separated by commas. */
    public static boolean goes(String noticeId, String chatId, String gone, String goneChats) {
        return in(noticeId, gone) || in(chatId, goneChats);
    }

    private static boolean in(String id, String list) {
        return id != null && !id.isEmpty() && list != null && Arrays.asList(list.split(",")).contains(id);
    }
}
