package com.anikamalhotra.listening_party.chat;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

// Sending is plain HTTP so the sender gets an answer back: the saved message, or why it was
// refused (e.g. "Chat is off"). Everyone else receives new messages over the WebSocket.
@RestController
public class ChatController {
    private final ChatService chatService;

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    @PostMapping("/api/rooms/{roomId}/messages")
    public ChatMessage send(@PathVariable String roomId, @RequestBody SendChatRequest req, HttpSession session) {
        return chatService.send(roomId, SpotifyUser.require(session), req);
    }

    // The last 100 messages you're allowed to see, oldest first, for when you (re)load the room
    @GetMapping("/api/rooms/{roomId}/messages")
    public List<ChatMessage> history(@PathVariable String roomId, HttpSession session) {
        return chatService.history(roomId, SpotifyUser.require(session));
    }
}
