import * as THREE from 'three';

export class MultiplayerManager {
    constructor(scene, camera, renderer) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.room = null;
        this.playerAvatars = new Map();
        this.playerHands = new Map(); // Store hand visualizations
        this.isVRMode = false;
        this.localPlayerPosition = { x: 0, y: 1.6, z: 5 };
        this.localPlayerRotation = { x: 0, y: 0, z: 0 };
        this.localHandData = new Map(); // Store local hand tracking data
        this.desktopControls = {
            mouseDown: false,
            mousePosition: { x: 0, y: 0 },
            drawing: false
        };
        
        // Desktop controls are now set up conditionally from main.js
    }

    async initialize() {
        try {
            this.room = new WebsimSocket();
            await this.room.initialize();
            
            console.log('Multiplayer initialized. Client ID:', this.room.clientId);
            
            // Set initial presence
            this.room.updatePresence({
                position: this.localPlayerPosition,
                rotation: this.localPlayerRotation,
                isVR: this.isVRMode,
                drawing: false,
                brushColor: 0xff0000,
                handTracking: {}, // Initialize hand tracking data
                timestamp: Date.now()
            });

            // Subscribe to presence changes
            this.room.subscribePresence((presence) => {
                this.updatePlayerAvatars(presence);
                this.updatePlayerHands(presence);
            });

            // Subscribe to room state changes
            this.room.subscribeRoomState((roomState) => {
                this.handleSharedDrawing(roomState);
            });

            // Handle drawing sync events
            this.room.onmessage = (event) => {
                const data = event.data;
                switch (data.type) {
                    case "connected":
                        console.log(`Player ${data.username} joined`);
                        break;
                    case "disconnected":
                        console.log(`Player ${data.username} left`);
                        this.removePlayerAvatar(data.clientId);
                        break;
                    case "strokeStart":
                        this.handleRemoteStrokeStart(data);
                        break;
                    case "strokePoint":
                        this.handleRemoteStrokePoint(data);
                        break;
                    case "strokeEnd":
                        this.handleRemoteStrokeEnd(data);
                        break;
                }
            };

        } catch (error) {
            console.error('Failed to initialize multiplayer:', error);
        }
    }

    setupDesktopControls() {
        if (!this.renderer.domElement) return;

        const canvas = this.renderer.domElement;
        
        // Mouse controls for desktop drawing
        canvas.addEventListener('mousedown', (event) => {
            if (!this.isVRMode) {
                this.desktopControls.mouseDown = true;
                this.desktopControls.drawing = true;
                this.updateMousePosition(event);
                this.startDesktopDrawing();
            }
        });

        canvas.addEventListener('mousemove', (event) => {
            if (!this.isVRMode && this.desktopControls.mouseDown) {
                this.updateMousePosition(event);
                this.continueDesktopDrawing();
            }
        });

        canvas.addEventListener('mouseup', () => {
            if (!this.isVRMode && this.desktopControls.mouseDown) {
                this.desktopControls.mouseDown = false;
                this.desktopControls.drawing = false;
                this.endDesktopDrawing();
            }
        });

        // Touch controls for mobile
        canvas.addEventListener('touchstart', (event) => {
            if (!this.isVRMode) {
                event.preventDefault();
                this.desktopControls.mouseDown = true;
                this.desktopControls.drawing = true;
                this.updateTouchPosition(event);
                this.startDesktopDrawing();
            }
        });

        canvas.addEventListener('touchmove', (event) => {
            if (!this.isVRMode && this.desktopControls.mouseDown) {
                event.preventDefault();
                this.updateTouchPosition(event);
                this.continueDesktopDrawing();
            }
        });

        canvas.addEventListener('touchend', (event) => {
            if (!this.isVRMode && this.desktopControls.mouseDown) {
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
        const position = this.getDesktopDrawingPosition();
        const strokeId = `${this.room.clientId}_${Date.now()}`;
        
        // Broadcast stroke start
        this.room.send({
            type: "strokeStart",
            strokeId,
            position: { x: position.x, y: position.y, z: position.z },
            color: 0xff0000,
            clientId: this.room.clientId,
            username: this.room.peers[this.room.clientId]?.username || 'Unknown'
        });

        // Update local presence
        this.room.updatePresence({
            drawing: true,
            currentStroke: strokeId
        });
    }

    continueDesktopDrawing() {
        const position = this.getDesktopDrawingPosition();
        
        // Broadcast stroke point
        this.room.send({
            type: "strokePoint",
            position: { x: position.x, y: position.y, z: position.z },
            clientId: this.room.clientId
        });
    }

    endDesktopDrawing() {
        // Broadcast stroke end
        this.room.send({
            type: "strokeEnd",
            clientId: this.room.clientId
        });

        // Update local presence
        this.room.updatePresence({
            drawing: false,
            currentStroke: null
        });
    }

    handleRemoteStrokeStart(data) {
        if (data.clientId === this.room.clientId) return;
        
        // Create new stroke for remote player
        document.dispatchEvent(new CustomEvent('remoteStrokeStart', {
            detail: {
                strokeId: data.strokeId,
                position: data.position,
                color: data.color,
                clientId: data.clientId,
                username: data.username
            }
        }));
    }

    handleRemoteStrokePoint(data) {
        if (data.clientId === this.room.clientId) return;
        
        // Add point to remote stroke
        document.dispatchEvent(new CustomEvent('remoteStrokePoint', {
            detail: {
                position: data.position,
                clientId: data.clientId
            }
        }));
    }

    handleRemoteStrokeEnd(data) {
        if (data.clientId === this.room.clientId) return;
        
        // Finish remote stroke
        document.dispatchEvent(new CustomEvent('remoteStrokeEnd', {
            detail: {
                clientId: data.clientId
            }
        }));
    }

    updatePlayerAvatars(presence) {
        // Update avatars for all connected players
        Object.keys(presence).forEach(clientId => {
            if (clientId === this.room.clientId) return; // Skip self
            
            const playerData = presence[clientId];
            const peerData = this.room.peers[clientId];
            
            if (playerData && peerData) {
                this.createOrUpdatePlayerAvatar(clientId, playerData, peerData);
            }
        });

        // Remove avatars for disconnected players
        this.playerAvatars.forEach((avatar, clientId) => {
            if (!presence[clientId]) {
                this.removePlayerAvatar(clientId);
            }
        });
    }

    createOrUpdatePlayerAvatar(clientId, playerData, peerData) {
        let avatar = this.playerAvatars.get(clientId);
        
        if (!avatar) {
            // Create new avatar
            avatar = this.createPlayerAvatar(peerData.username, playerData.isVR);
            this.playerAvatars.set(clientId, avatar);
            this.scene.add(avatar);
            console.log(`Created avatar for ${peerData.username} (${playerData.isVR ? 'VR' : 'Desktop'})`);
        }

        // Update avatar position
        if (playerData.position) {
            avatar.position.set(
                playerData.position.x,
                playerData.position.y,
                playerData.position.z
            );
        }

        // Update avatar rotation
        if (playerData.rotation) {
            avatar.rotation.set(
                playerData.rotation.x,
                playerData.rotation.y,
                playerData.rotation.z
            );
        }

        // Update drawing indicator
        const drawingIndicator = avatar.getObjectByName('drawingIndicator');
        if (drawingIndicator) {
            drawingIndicator.visible = playerData.drawing || false;
        }
    }

    createPlayerAvatar(username, isVR) {
        const avatarGroup = new THREE.Group();
        
        // Head
        const headGeometry = new THREE.SphereGeometry(0.1, 8, 8);
        const headMaterial = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
        const head = new THREE.Mesh(headGeometry, headMaterial);
        head.position.y = 0.1;
        avatarGroup.add(head);

        // Body (different for VR vs Desktop)
        if (isVR) {
            // VR user - show headset and controllers
            const headsetGeometry = new THREE.BoxGeometry(0.15, 0.08, 0.1);
            const headsetMaterial = new THREE.MeshBasicMaterial({ color: 0x333333 });
            const headset = new THREE.Mesh(headsetGeometry, headsetMaterial);
            headset.position.y = 0.1;
            avatarGroup.add(headset);
        } else {
            // Desktop user - show simple body
            const bodyGeometry = new THREE.CylinderGeometry(0.05, 0.08, 0.3, 8);
            const bodyMaterial = new THREE.MeshBasicMaterial({ color: 0x0088ff });
            const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
            body.position.y = -0.1;
            avatarGroup.add(body);
        }

        // Username label
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = 256;
        canvas.height = 64;
        context.fillStyle = 'rgba(0,0,0,0.8)';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = 'white';
        context.font = '24px Arial';
        context.textAlign = 'center';
        context.fillText(username, canvas.width / 2, canvas.height / 2 + 8);
        
        const labelTexture = new THREE.CanvasTexture(canvas);
        const labelMaterial = new THREE.MeshBasicMaterial({ 
            map: labelTexture, 
            transparent: true 
        });
        const labelGeometry = new THREE.PlaneGeometry(0.5, 0.125);
        const label = new THREE.Mesh(labelGeometry, labelMaterial);
        label.position.y = 0.25;
        avatarGroup.add(label);

        // Drawing indicator
        const indicatorGeometry = new THREE.SphereGeometry(0.02, 8, 8);
        const indicatorMaterial = new THREE.MeshBasicMaterial({ 
            color: 0xff0000, 
            transparent: true, 
            opacity: 0.8 
        });
        const drawingIndicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial);
        drawingIndicator.name = 'drawingIndicator';
        drawingIndicator.position.set(0.15, 0.1, 0);
        drawingIndicator.visible = false;
        avatarGroup.add(drawingIndicator);

        return avatarGroup;
    }

    removePlayerAvatar(clientId) {
        const avatar = this.playerAvatars.get(clientId);
        if (avatar) {
            this.scene.remove(avatar);
            this.playerAvatars.delete(clientId);
            console.log(`Removed avatar for client ${clientId}`);
        }
        
        // Also remove hands when avatar is removed
        this.removePlayerHands(clientId);
    }

    updateVRMode(isVR) {
        this.isVRMode = isVR;
        
        // Update presence
        this.room.updatePresence({
            isVR: isVR
        });
    }

    updatePlayerPosition(position, rotation = null) {
        this.localPlayerPosition = position;
        if (rotation) {
            this.localPlayerRotation = rotation;
        }

        // Update presence with throttling
        const now = Date.now();
        if (!this.lastPositionUpdate || now - this.lastPositionUpdate > 50) {
            this.room.updatePresence({
                position: this.localPlayerPosition,
                rotation: this.localPlayerRotation,
                timestamp: now
            });
            this.lastPositionUpdate = now;
        }
    }

    broadcastStrokeStart(position, color, strokeId) {
        this.room.send({
            type: "strokeStart",
            strokeId,
            position: { x: position.x, y: position.y, z: position.z },
            color,
            clientId: this.room.clientId,
            username: this.room.peers[this.room.clientId]?.username || 'Unknown'
        });
    }

    broadcastStrokePoint(position) {
        this.room.send({
            type: "strokePoint",
            position: { x: position.x, y: position.y, z: position.z },
            clientId: this.room.clientId
        });
    }

    broadcastStrokeEnd() {
        this.room.send({
            type: "strokeEnd",
            clientId: this.room.clientId
        });
    }

    handleSharedDrawing(roomState) {
        // Handle shared drawing state updates if needed
        // For now, we're using events for real-time drawing sync
    }

    updateHandTracking(handedness, handData) {
        // Store local hand data
        this.localHandData.set(handedness, handData);

        // Update presence with hand tracking data (throttled)
        const now = Date.now();
        if (!this.lastHandUpdate || now - this.lastHandUpdate > 30) { // 30ms throttle for smooth hand updates
            const handTrackingData = {};
            this.localHandData.forEach((data, hand) => {
                handTrackingData[hand] = data;
            });

            this.room.updatePresence({
                handTracking: handTrackingData,
                timestamp: now
            });
            this.lastHandUpdate = now;
        }
    }

    updatePlayerHands(presence) {
        // Update hands for all connected players
        Object.keys(presence).forEach(clientId => {
            if (clientId === this.room.clientId) return; // Skip self
            
            const playerData = presence[clientId];
            const peerData = this.room.peers[clientId];
            
            if (playerData && playerData.handTracking && peerData) {
                this.createOrUpdatePlayerHands(clientId, playerData.handTracking, peerData);
            }
        });

        // Remove hands for disconnected players
        this.playerHands.forEach((handGroup, clientId) => {
            if (!presence[clientId]) {
                this.removePlayerHands(clientId);
            }
        });
    }

    createOrUpdatePlayerHands(clientId, handTrackingData, peerData) {
        let handGroup = this.playerHands.get(clientId);
        
        if (!handGroup) {
            // Create new hand group
            handGroup = new THREE.Group();
            handGroup.name = `hands_${clientId}`;
            this.playerHands.set(clientId, handGroup);
            this.scene.add(handGroup);
            console.log(`Created hands for ${peerData.username}`);
        }

        // Clear existing hand visuals
        handGroup.clear();

        // Create hand visuals for each hand
        Object.keys(handTrackingData).forEach(handedness => {
            const handData = handTrackingData[handedness];
            if (handData && handData.joints) {
                const handMesh = this.createHandVisualization(handData, handedness);
                handGroup.add(handMesh);
            }
        });
    }

    createHandVisualization(handData, handedness) {
        const handGroup = new THREE.Group();
        handGroup.name = `${handedness}_hand`;

        // Color coding for hands
        const handColor = handedness === 'left' ? 0x00ff00 : 0x0000ff;
        const pinchColor = handData.gestures.pinching ? 0xff0000 : handColor;

        // Create joint spheres
        Object.keys(handData.joints).forEach(jointName => {
            const joint = handData.joints[jointName];
            const jointGeometry = new THREE.SphereGeometry(0.008, 8, 8);
            const jointMaterial = new THREE.MeshBasicMaterial({ 
                color: jointName.includes('tip') ? pinchColor : handColor,
                transparent: true,
                opacity: 0.8
            });
            const jointMesh = new THREE.Mesh(jointGeometry, jointMaterial);
            
            jointMesh.position.set(
                joint.position.x,
                joint.position.y,
                joint.position.z
            );
            
            jointMesh.name = jointName;
            handGroup.add(jointMesh);
        });

        // Create connections between joints
        if (handData.joints.wrist && handData.joints.indexTip) {
            const lineGeometry = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(handData.joints.wrist.position.x, handData.joints.wrist.position.y, handData.joints.wrist.position.z),
                new THREE.Vector3(handData.joints.indexTip.position.x, handData.joints.indexTip.position.y, handData.joints.indexTip.position.z)
            ]);
            const lineMaterial = new THREE.LineBasicMaterial({ 
                color: handColor, 
                transparent: true, 
                opacity: 0.6 
            });
            const line = new THREE.Line(lineGeometry, lineMaterial);
            handGroup.add(line);
        }

        if (handData.joints.wrist && handData.joints.thumbTip) {
            const lineGeometry = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(handData.joints.wrist.position.x, handData.joints.wrist.position.y, handData.joints.wrist.position.z),
                new THREE.Vector3(handData.joints.thumbTip.position.x, handData.joints.thumbTip.position.y, handData.joints.thumbTip.position.z)
            ]);
            const lineMaterial = new THREE.LineBasicMaterial({ 
                color: handColor, 
                transparent: true, 
                opacity: 0.6 
            });
            const line = new THREE.Line(lineGeometry, lineMaterial);
            handGroup.add(line);
        }

        // Add pinch indicator
        if (handData.gestures.pinching && handData.joints.indexTip && handData.joints.thumbTip) {
            const pinchPos = new THREE.Vector3(
                (handData.joints.indexTip.position.x + handData.joints.thumbTip.position.x) / 2,
                (handData.joints.indexTip.position.y + handData.joints.thumbTip.position.y) / 2,
                (handData.joints.indexTip.position.z + handData.joints.thumbTip.position.z) / 2
            );
            
            const pinchGeometry = new THREE.SphereGeometry(0.015, 8, 8);
            const pinchMaterial = new THREE.MeshBasicMaterial({ 
                color: 0xff0000, 
                transparent: true, 
                opacity: handData.gestures.pinchStrength 
            });
            const pinchIndicator = new THREE.Mesh(pinchGeometry, pinchMaterial);
            pinchIndicator.position.copy(pinchPos);
            pinchIndicator.name = 'pinchIndicator';
            handGroup.add(pinchIndicator);
        }

        return handGroup;
    }

    removePlayerHands(clientId) {
        const handGroup = this.playerHands.get(clientId);
        if (handGroup) {
            this.scene.remove(handGroup);
            this.playerHands.delete(clientId);
            console.log(`Removed hands for client ${clientId}`);
        }
    }
}