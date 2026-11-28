package com.anikamalhotra.listening_party.room;

import java.time.Instant;
import java.util.List;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface RoomRepository extends MongoRepository<Room, String> {
    // Live rooms nobody has touched since `cutoff` (used by the cleanup job)
    List<Room> findByEndedAtIsNullAndLastUpdatedAtBefore(Instant cutoff);

    // Rooms that ended before `cutoff` and can be deleted
    List<Room> findByEndedAtBefore(Instant cutoff);
}
