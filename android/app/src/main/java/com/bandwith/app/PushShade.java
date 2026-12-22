package com.bandwith.app;

import java.util.Arrays;

/**
 * Which notices leave the shade when something was opened, deleted or
 * withdrawn on another device (migration 309). That push may wait for hours in
 * a sleeping phone: what arrived after it was counted is never touched.
 */
public final class PushShade {
    static final String NOTICE = "bw_notification_id";
    static final String MESSAGE = "bw_message_id";
    static final String CHAT = "bw_chat_id";
    static final String SENT = "bw_sent_at";

    /** What the push says: ids separated by commas, the number left, when it was counted. */
    private final String gone;
    private final String goneMessages;
    private final String goneChats;
    private final boolean nothingLeft;
    private final long countedAt;

    PushShade(String gone, String goneMessages, String goneChats, String number, String countedAt) {
        this.gone = gone;
        this.goneMessages = goneMessages;
        this.goneChats = goneChats;
        this.nothingLeft = "0".equals(number);
        long at = 0;
        try {
            at = countedAt == null ? 0 : Long.parseLong(countedAt);
        } catch (NumberFormatException ignored) {
            // Not known: only what is named goes.
        }
        this.countedAt = at;
    }

    /** Does this notice go? sentAt: when its own push was sent. */
    boolean goes(String noticeId, String messageId, String chatId, long sentAt) {
        if (in(noticeId, gone) || in(messageId, goneMessages)) return true;
        return sentAt < countedAt && (nothingLeft || in(chatId, goneChats));
    }

    private static boolean in(String id, String list) {
        return id != null && !id.isEmpty() && list != null && Arrays.asList(list.split(",")).contains(id);
    }
}
