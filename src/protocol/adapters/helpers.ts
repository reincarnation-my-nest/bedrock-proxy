export function addLegacyClientDataFields(claims: Record<string, unknown>): Record<string, unknown> {
    const result = { ...claims };

    if (typeof result.FilterProfanity !== 'boolean') {
        result.FilterProfanity = false;
    }
    if (typeof result.PartyId !== 'string') {
        result.PartyId = '';
    }
    if (typeof result.IsPartyLeader !== 'boolean') {
        result.IsPartyLeader = false;
    }

    return result;
}
