using AetherQuest.Network;
using UnityEngine;
using UnityEngine.EventSystems;

namespace AetherQuest.Board
{
    public sealed class NetworkToken : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        [SerializeField] private string tokenId;
        [SerializeField] private float gridSize = 1f;
        [SerializeField] private bool snapToGrid = true;
        [SerializeField] private float remoteSmoothing = 22f;

        private Camera boardCamera;
        private Vector3 targetPosition;
        private Vector3 dragOffset;
        private long sequence;
        private bool dragging;
        private float nextPreviewAt;

        public string TokenId => tokenId;

        private void Awake()
        {
            boardCamera = Camera.main;
            targetPosition = transform.position;
        }

        private void Update()
        {
            if (dragging) return;
            var t = 1f - Mathf.Exp(-remoteSmoothing * Time.deltaTime);
            transform.position = Vector3.Lerp(transform.position, targetPosition, t);
        }

        public void ApplyRemote(Vector2 position, bool immediate = false)
        {
            targetPosition = new Vector3(position.x, position.y, transform.position.z);
            if (immediate) transform.position = targetPosition;
        }

        public void OnPointerDown(PointerEventData eventData)
        {
            dragging = true;
            dragOffset = transform.position - ScreenToBoard(eventData.position);
        }

        public void OnDrag(PointerEventData eventData)
        {
            var point = ScreenToBoard(eventData.position) + dragOffset;
            transform.position = new Vector3(point.x, point.y, transform.position.z);
            targetPosition = transform.position;

            if (Time.unscaledTime < nextPreviewAt) return;
            nextPreviewAt = Time.unscaledTime + 1f / 20f;
            _ = SendMoveAsync(MatchOpcode.TokenMovePreview, transform.position);
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            dragging = false;
            if (snapToGrid)
            {
                targetPosition.x = Mathf.Round(targetPosition.x / gridSize) * gridSize;
                targetPosition.y = Mathf.Round(targetPosition.y / gridSize) * gridSize;
                transform.position = targetPosition;
            }
            _ = SendMoveAsync(MatchOpcode.TokenMoveCommit, targetPosition);
        }

        private async System.Threading.Tasks.Task SendMoveAsync(MatchOpcode opcode, Vector3 point)
        {
            var message = new TokenMoveMessage
            {
                tokenId = tokenId,
                x = point.x,
                y = point.y,
                sequence = ++sequence
            };
            await NakamaSession.Instance.SendAsync(opcode, MatchJson.Encode(message));
        }

        private Vector3 ScreenToBoard(Vector2 screen)
        {
            var world = boardCamera.ScreenToWorldPoint(new Vector3(screen.x, screen.y, -boardCamera.transform.position.z));
            world.z = transform.position.z;
            return world;
        }
    }
}
