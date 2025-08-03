import * as THREE from 'three';

export class DesktopControls {
    constructor(renderer, camera) {
        this.renderer = renderer;
        this.camera = camera;
        this.desktopControls = {
            mouseDown: false,
            mousePosition: { x: 0, y: 0 },
            drawing: false
        };
        this.onDrawingCallback = null;
    }

    setDrawingCallback(callback) {
        this.onDrawingCallback = callback;
    }

    setupDesktopControls() {
        if (!this.renderer.domElement) return;

        const canvas = this.renderer.domElement;
        
        // Mouse controls for desktop drawing
        canvas.addEventListener('mousedown', (event) => {
            this.desktopControls.mouseDown = true;
            this.desktopControls.drawing = true;
            this.updateMousePosition(event);
            this.startDesktopDrawing();
        });

        canvas.addEventListener('mousemove', (event) => {
            if (this.desktopControls.mouseDown) {
                this.updateMousePosition(event);
                this.continueDesktopDrawing();
            }
        });

        canvas.addEventListener('mouseup', () => {
            if (this.desktopControls.mouseDown) {
                this.desktopControls.mouseDown = false;
                this.desktopControls.drawing = false;
                this.endDesktopDrawing();
            }
        });

        // Touch controls for mobile
        canvas.addEventListener('touchstart', (event) => {
            event.preventDefault();
            this.desktopControls.mouseDown = true;
            this.desktopControls.drawing = true;
            this.updateTouchPosition(event);
            this.startDesktopDrawing();
        });

        canvas.addEventListener('touchmove', (event) => {
            if (this.desktopControls.mouseDown) {
                event.preventDefault();
                this.updateTouchPosition(event);
                this.continueDesktopDrawing();
            }
        });

        canvas.addEventListener('touchend', (event) => {
            if (this.desktopControls.mouseDown) {
                event.preventDefault();
                this.desktopControls.mouseDown = false;
                this.desktopControls.drawing = false;
                this.endDesktopDrawing();
            }
        });
    }

    updateMousePosition(event) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.desktopControls.mousePosition.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.desktopControls.mousePosition.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    }

    updateTouchPosition(event) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        const touch = event.touches[0];
        this.desktopControls.mousePosition.x = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
        this.desktopControls.mousePosition.y = -((touch.clientY - rect.top) / rect.height) * 2 + 1;
    }

    getDesktopDrawingPosition() {
        // Convert screen coordinates to world coordinates
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(this.desktopControls.mousePosition, this.camera);
        
        // Cast ray forward from camera
        const direction = raycaster.ray.direction.clone();
        const distance = 2; // Draw 2 meters in front of camera
        const worldPos = this.camera.position.clone().add(direction.multiplyScalar(distance));
        
        return worldPos;
    }

    startDesktopDrawing() {
        if (this.onDrawingCallback) {
            const position = this.getDesktopDrawingPosition();
            this.onDrawingCallback('start', position);
        }
    }

    continueDesktopDrawing() {
        if (this.onDrawingCallback) {
            const position = this.getDesktopDrawingPosition();
            this.onDrawingCallback('continue', position);
        }
    }

    endDesktopDrawing() {
        if (this.onDrawingCallback) {
            this.onDrawingCallback('end', null);
        }
    }

    isDrawing() {
        return this.desktopControls.drawing;
    }
}