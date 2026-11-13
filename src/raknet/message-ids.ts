export const RAKNET_PROTOCOL = 11;

export const ID_CONNECTED_PING = 0x00;
export const ID_UNCONNECTED_PING = 0x01;
export const ID_UNCONNECTED_PING_OPEN_CONNECTIONS = 0x02;
export const ID_CONNECTED_PONG = 0x03;
export const ID_OPEN_CONNECTION_REQUEST_1 = 0x05;
export const ID_OPEN_CONNECTION_REPLY_1 = 0x06;
export const ID_OPEN_CONNECTION_REQUEST_2 = 0x07;
export const ID_OPEN_CONNECTION_REPLY_2 = 0x08;
export const ID_CONNECTION_REQUEST = 0x09;
export const ID_CONNECTION_REQUEST_ACCEPTED = 0x10;
export const ID_ALREADY_CONNECTED = 0x12;
export const ID_NEW_INCOMING_CONNECTION = 0x13;
export const ID_NO_FREE_INCOMING_CONNECTIONS = 0x14;
export const ID_DISCONNECT_NOTIFICATION = 0x15;
export const ID_CONNECTION_BANNED = 0x17;
export const ID_INCOMPATIBLE_PROTOCOL_VERSION = 0x19;
export const ID_IP_RECENTLY_CONNECTED = 0x1a;
export const ID_UNCONNECTED_PONG = 0x1c;

export const UNCONNECTED_SEQUENCE = Buffer.from([
    0x00, 0xff, 0xff, 0x00, 0xfe, 0xfe, 0xfe, 0xfe,
    0xfd, 0xfd, 0xfd, 0xfd, 0x12, 0x34, 0x56, 0x78,
]);
