package com.anikamalhotra.listening_party.chat;

import java.util.List;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface ChatMessageRepository extends MongoRepository<ChatMessage, String> {
    // Newest 100 first; the controller flips them back into reading order
    List<ChatMessage> findTop100ByRoomIdOrderBySentAtMsDesc(String roomId);
    void deleteByRoomId(String roomId);
}
