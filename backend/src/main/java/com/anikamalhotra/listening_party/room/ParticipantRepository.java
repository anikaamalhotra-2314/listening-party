package com.anikamalhotra.listening_party.room;

import java.util.List;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface ParticipantRepository extends MongoRepository<Participant, String> {
    List<Participant> findByRoomId(String roomId);
}
