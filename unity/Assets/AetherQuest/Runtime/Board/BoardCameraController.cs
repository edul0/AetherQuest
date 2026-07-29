using UnityEngine;
using UnityEngine.InputSystem;

namespace AetherQuest.Board
{
    [RequireComponent(typeof(Camera))]
    public sealed class BoardCameraController : MonoBehaviour
    {
        [SerializeField] private float minSize = 3f;
        [SerializeField] private float maxSize = 40f;
        [SerializeField] private float zoomSpeed = 0.008f;
        [SerializeField] private float panDamping = 16f;

        private Camera boardCamera;
        private Vector3 targetPosition;
        private float targetSize;
        private Vector2? previousPointer;

        private void Awake()
        {
            boardCamera = GetComponent<Camera>();
            targetPosition = transform.position;
            targetSize = boardCamera.orthographicSize;
        }

        private void Update()
        {
            var pointer = Pointer.current;
            if (pointer == null) return;

            var position = pointer.position.ReadValue();
            if (pointer.press.isPressed)
            {
                if (previousPointer.HasValue)
                {
                    var delta = position - previousPointer.Value;
                    var worldScale = boardCamera.orthographicSize * 2f / Screen.height;
                    targetPosition -= new Vector3(delta.x, delta.y) * worldScale;
                }
                previousPointer = position;
            }
            else previousPointer = null;

            var scroll = pointer.scroll.ReadValue().y;
            if (Mathf.Abs(scroll) > 0.01f)
                targetSize = Mathf.Clamp(targetSize - scroll * zoomSpeed, minSize, maxSize);

            var t = 1f - Mathf.Exp(-panDamping * Time.unscaledDeltaTime);
            transform.position = Vector3.Lerp(transform.position, targetPosition, t);
            boardCamera.orthographicSize = Mathf.Lerp(boardCamera.orthographicSize, targetSize, t);
        }
    }
}
