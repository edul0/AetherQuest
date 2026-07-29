using System;
using System.Threading.Tasks;
using Nakama;
using UnityEngine;

namespace AetherQuest.Network
{
    public sealed class NakamaSession : MonoBehaviour
    {
        public static NakamaSession Instance { get; private set; }

        [SerializeField] private string scheme = "http";
        [SerializeField] private string host = "127.0.0.1";
        [SerializeField] private int port = 7350;
        [SerializeField] private string serverKey = "aetherquest-dev";

        public IClient Client { get; private set; }
        public ISocket Socket { get; private set; }
        public ISession Session { get; private set; }
        public IMatch Match { get; private set; }

        public event Action<IMatchState> MatchStateReceived;
        public event Action Connected;
        public event Action Disconnected;

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }

            Instance = this;
            DontDestroyOnLoad(gameObject);
            Client = new Client(scheme, host, port, serverKey, UnityWebRequestAdapter.Instance);
            Socket = Client.NewSocket();
            Socket.ReceivedMatchState += state => MatchStateReceived?.Invoke(state);
            Socket.Closed += () => Disconnected?.Invoke();
        }

        public async Task AuthenticateDeviceAsync(string displayName)
        {
            var deviceId = SystemInfo.deviceUniqueIdentifier;
            Session = await Client.AuthenticateDeviceAsync(deviceId, displayName, true);
            await Socket.ConnectAsync(Session, true);
            Connected?.Invoke();
        }

        public async Task CreateRoomAsync(string roomName)
        {
            Match = await Socket.CreateMatchAsync(roomName);
            await RequestSnapshotAsync();
        }

        public async Task JoinRoomAsync(string matchId)
        {
            Match = await Socket.JoinMatchAsync(matchId);
            await RequestSnapshotAsync();
        }

        public Task SendAsync(MatchOpcode opcode, byte[] payload) =>
            Match == null
                ? Task.FromException(new InvalidOperationException("No active match."))
                : Socket.SendMatchStateAsync(Match.Id, (long)opcode, payload);

        public Task RequestSnapshotAsync() =>
            SendAsync(MatchOpcode.SnapshotRequest, Array.Empty<byte>());

        private async void OnApplicationQuit()
        {
            if (Socket != null) await Socket.CloseAsync();
        }
    }
}
