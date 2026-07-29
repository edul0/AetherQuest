using System;
using UnityEngine;

namespace AetherQuest.Network
{
    public enum MatchOpcode : long
    {
        SnapshotRequest = 1,
        Snapshot = 2,
        TokenMovePreview = 10,
        TokenMoveCommit = 11,
        TokenCreated = 12,
        TokenRemoved = 13,
        Ping = 20
    }

    [Serializable]
    public struct TokenState
    {
        public string id;
        public string label;
        public string ownerId;
        public float x;
        public float y;
        public float size;
        public string color;
        public long revision;
    }

    [Serializable]
    public struct TokenMoveMessage
    {
        public string tokenId;
        public float x;
        public float y;
        public long sequence;
    }

    [Serializable]
    public struct MatchSnapshot
    {
        public string roomCode;
        public TokenState[] tokens;
        public long revision;
    }

    public static class MatchJson
    {
        public static byte[] Encode<T>(T value) =>
            System.Text.Encoding.UTF8.GetBytes(JsonUtility.ToJson(value));

        public static T Decode<T>(byte[] value) =>
            JsonUtility.FromJson<T>(System.Text.Encoding.UTF8.GetString(value));
    }
}
