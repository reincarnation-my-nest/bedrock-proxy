export const PacketIds = {
    Login:                   0x01,
    NetworkSettings:         0x8f,
    RequestNetworkSettings:  0xc1,
    ServerToClientHandshake: 0x03,
    ClientToServerHandshake: 0x04,
} as const;
