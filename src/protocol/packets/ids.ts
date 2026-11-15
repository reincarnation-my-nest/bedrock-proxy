export const PacketIds = {
    Login:                   0x01,
    ServerToClientHandshake: 0x03,
    ClientToServerHandshake: 0x04,
    MobEquipment:            0x1f,
    InventorySlot:           0x32,
    NetworkSettings:         0x8f,
    RequestNetworkSettings:  0xc1,
    UpdateBlock:             0x15,
    LevelChunk:              0x3a,
    SetEntityData:           0x27,
    LevelSoundEvent:         0x7b,
} as const;
