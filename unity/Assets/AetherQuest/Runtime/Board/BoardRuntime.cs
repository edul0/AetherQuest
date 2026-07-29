using System.Collections.Generic;
using AetherQuest.Network;
using Nakama;
using UnityEngine;

namespace AetherQuest.Board
{
    public sealed class BoardRuntime : MonoBehaviour
    {
        [SerializeField] private NetworkToken tokenPrefab;
        private readonly Dictionary<string, NetworkToken> tokens = new();

        private void OnEnable() =>
            NakamaSession.Instance.MatchStateReceived += OnMatchState;

        private void OnDisable()
        {
            if (NakamaSession.Instance != null)
                NakamaSession.Instance.MatchStateReceived -= OnMatchState;
        }

        private void OnMatchState(IMatchState state)
        {
            switch ((MatchOpcode)state.OpCode)
            {
                case MatchOpcode.Snapshot:
                    ApplySnapshot(MatchJson.Decode<MatchSnapshot>(state.State));
                    break;
                case MatchOpcode.TokenMovePreview:
                case MatchOpcode.TokenMoveCommit:
                    ApplyMove(MatchJson.Decode<TokenMoveMessage>(state.State));
                    break;
            }
        }

        private void ApplySnapshot(MatchSnapshot snapshot)
        {
            foreach (var state in snapshot.tokens)
                GetOrCreate(state).ApplyRemote(new Vector2(state.x, state.y), true);
        }

        private void ApplyMove(TokenMoveMessage move)
        {
            if (tokens.TryGetValue(move.tokenId, out var token))
                token.ApplyRemote(new Vector2(move.x, move.y));
        }

        private NetworkToken GetOrCreate(TokenState state)
        {
            if (tokens.TryGetValue(state.id, out var existing)) return existing;
            var token = Instantiate(tokenPrefab, new Vector3(state.x, state.y), Quaternion.identity, transform);
            token.name = $"Token · {state.label}";
            tokens[state.id] = token;
            return token;
        }
    }
}
