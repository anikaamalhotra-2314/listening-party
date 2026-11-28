package com.anikamalhotra.listening_party.room;

// What listeners can do in the room's chat. The host can always post (except when it's OFF).
//   OPEN       everyone chats freely
//   REACTIONS  listeners can only send one of the allowed emoji reactions
//   QA         listeners can only ask questions, which only the host sees until the host answers
//   OFF        no chat at all
public enum ChatMode { OPEN, REACTIONS, QA, OFF }
