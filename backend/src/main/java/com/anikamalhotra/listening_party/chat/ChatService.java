package com.anikamalhotra.listening_party.chat;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.chat.ChatMessage.Kind;
import com.anikamalhotra.listening_party.room.ChatMode;
import com.anikamalhotra.listening_party.room.Participant;
import com.anikamalhotra.listening_party.room.Role;
import com.anikamalhotra.listening_party.room.Room;
import com.anikamalhotra.listening_party.room.RoomRepository;
import com.anikamalhotra.listening_party.room.RoomService;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

// Decides who may say what, based on the room's chat mode, then saves and delivers each message.
@Service
public class ChatService {
    static final int MAX_LENGTH = 500;
    // Keep in sync with REACTIONS in the frontend's api.ts
    static final Set<String> REACTIONS = Set.of("❤️", "✨", "😊", "🔥", "😭", "🙌", "👏", "😍", "💀", "🎶");

    private final ChatMessageRepository chatRepository;
    private final RoomRepository roomRepository;
    private final RoomService roomService;
    private final SimpMessagingTemplate broker;

    public ChatService(ChatMessageRepository chatRepository, RoomRepository roomRepository,
                       RoomService roomService, SimpMessagingTemplate broker) {
        this.chatRepository = chatRepository;
        this.roomRepository = roomRepository;
        this.roomService = roomService;
        this.broker = broker;
    }

    static String chatTopic(String roomId) {
        return "/topic/rooms/" + roomId + "/chat";
    }

    // Only the host may subscribe here (see RoomAccessInterceptor)
    static String questionsTopic(String roomId) {
        return "/topic/rooms/" + roomId + "/questions";
    }

    public ChatMessage send(String roomId, SpotifyUser user, SendChatRequest req) {
        Participant sender = roomService.requireParticipant(roomId, user);
        Room room = roomRepository.findById(roomId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Room not found"));
        ChatMode mode = room.getChatMode() == null ? ChatMode.OPEN : room.getChatMode();
        boolean isHost = sender.getRole() == Role.HOST;

        String text = req == null || req.text() == null ? "" : req.text().strip();
        if (text.isEmpty()) throw badRequest("Empty message");
        if (text.length() > MAX_LENGTH) text = text.substring(0, MAX_LENGTH);
        if (mode == ChatMode.OFF) throw forbidden("Chat is off for this party");

        ChatMessage msg = new ChatMessage();
        msg.setRoomId(roomId);
        msg.setSpotifyUserId(user.id());
        msg.setSenderName(user.displayName());
        msg.setText(text);
        msg.setSentAtMs(System.currentTimeMillis());

        // The host answering a listener's question
        if (req.replyToId() != null) {
            if (!isHost) throw forbidden("Only the host can answer questions");
            ChatMessage question = chatRepository.findById(req.replyToId())
                    .filter(q -> roomId.equals(q.getRoomId()) && q.getKind() == Kind.QUESTION)
                    .orElseThrow(() -> badRequest("That question isn't in this room"));
            question.setAnswered(true);
            chatRepository.save(question);

            msg.setKind(Kind.ANSWER);
            msg.setReplyToId(question.getId());
            msg.setReplyToText(question.getText());
            msg.setReplyToName(question.getSenderName());
            msg.setReplyToSpotifyUserId(question.getSpotifyUserId());
            return broadcast(chatRepository.save(msg));
        }

        // Listeners' reaction buttons (♥ ✦ ☺ ...) work in every mode except OFF
        if (!isHost && REACTIONS.contains(text)) {
            msg.setKind(Kind.REACTION);
            return broadcast(chatRepository.save(msg));
        }

        if (isHost || mode == ChatMode.OPEN) {
            msg.setKind(Kind.MESSAGE);
            return broadcast(chatRepository.save(msg));
        }

        if (mode == ChatMode.REACTIONS) throw forbidden("Only emoji reactions are allowed in this party");

        // QA: the question goes to the host only. The asker gets it back as this method's result.
        msg.setKind(Kind.QUESTION);
        ChatMessage saved = chatRepository.save(msg);
        broker.convertAndSend(questionsTopic(roomId), saved);
        return saved;
    }

    // The last 100 messages, oldest first. Listeners don't see other people's unanswered
    // questions; answered ones show up inside the host's ANSWER instead.
    public List<ChatMessage> history(String roomId, SpotifyUser user) {
        Participant viewer = roomService.requireParticipant(roomId, user);
        List<ChatMessage> messages = new ArrayList<>(chatRepository.findTop100ByRoomIdOrderBySentAtMsDesc(roomId));
        Collections.reverse(messages);
        if (viewer.getRole() != Role.HOST) {
            messages.removeIf(m -> m.getKind() == Kind.QUESTION
                    && (m.isAnswered() || !user.id().equals(m.getSpotifyUserId())));
        }
        return messages;
    }

    private ChatMessage broadcast(ChatMessage msg) {
        broker.convertAndSend(chatTopic(msg.getRoomId()), msg);
        return msg;
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException forbidden(String message) {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, message);
    }
}
