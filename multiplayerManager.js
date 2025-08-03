import * as THREE from 'three';

export class MultiplayerManager {
    constructor(scene, camera, renderer) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.room = null;
        this.playerAvatars = new Map();
        this.isVRMode = false;
        this.localPlayerPosition = { x: 0, y: 1.6, z: 5 };
        this.localPlayerRotation = { x: 0, y: 0, z: 0 };
        this.desktopControls = {
            mouseDown: false,
            mousePosition: { x: 0, y: 0 },
            drawing: false
        };
        
        // Hand tracking for multiplayer
        this.remoteHandData = new Map();
        this.handUpdateInterval = 30; // Increase frequency (was 50ms, now 30ms)
        this.lastHandBroadcast = 0;
        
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
                timestamp: Date.now()
            });

            // Subscribe to presence changes
            this.room.subscribePresence((presence) => {
                this.updatePlayerAvatars(presence);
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
                    case "handTracking":
                        this.handleRemoteHandTracking(data);
                        break;
                }
            };
            
            // Listen for local hand tracking data (only in VR mode)
            document.addEventListener('handTrackingData', (event) => {
                if (this.isVRMode) {
                    console.log('Broadcasting hand tracking data:', event.detail);
                    this.broadcastHandTracking(event.detail);
                }
            });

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
            
            // Add controller representations
            for (let i = 0; i < 2; i++) {
                const controllerGeometry = new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8);
                const controllerMaterial = new THREE.MeshBasicMaterial({ color: 0x666666 });
                const controller = new THREE.Mesh(controllerGeometry, controllerMaterial);
                controller.name = i === 0 ? 'leftController' : 'rightController';
                controller.position.set(i === 0 ? -0.3 : 0.3, 0, -0.1);
                avatarGroup.add(controller);
            }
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

    broadcastHandTracking(handData) {
        if (!this.room) return;
        
        const now = Date.now();
        if (now - this.lastHandBroadcast < this.handUpdateInterval) return;
        
        console.log(`Broadcasting ${handData.handedness} hand data with ${handData.validJointCount} joints`);
        
        this.room.send({
            type: "handTracking",
            handedness: handData.handedness,
            joints: handData.joints,
            clientId: this.room.clientId,
            timestamp: handData.timestamp,
            validJointCount: handData.validJointCount
        });
        
        this.lastHandBroadcast = now;
    }
    
    handleRemoteHandTracking(data) {
        if (data.clientId === this.room.clientId) return;
        
        console.log(`Received remote hand tracking from ${data.clientId}: ${data.handedness} hand with ${data.validJointCount} joints`);
        
        // Store remote hand data
        if (!this.remoteHandData.has(data.clientId)) {
            this.remoteHandData.set(data.clientId, {});
        }
        
        this.remoteHandData.get(data.clientId)[data.handedness] = {
            joints: data.joints,
            timestamp: data.timestamp
        };
        
        // Update hand visualization for this player
        this.updatePlayerHandVisualization(data.clientId, data.handedness, data.joints);
    }
    
    updatePlayerHandVisualization(clientId, handedness, joints) {
        const avatar = this.playerAvatars.get(clientId);
        if (!avatar) {
            console.log(`No avatar found for client ${clientId}`);
            return;
        }
        
        console.log(`Updating hand visualization for ${clientId} ${handedness} hand`);
        
        const handGroupName = `${handedness}Hand`;
        let handGroup = avatar.getObjectByName(handGroupName);
        
        if (!handGroup) {
            handGroup = new THREE.Group();
            handGroup.name = handGroupName;
            avatar.add(handGroup);
            console.log(`Created new hand group for ${clientId} ${handedness}`);
        }
        
        // Clear existing hand visualization
        handGroup.clear();
        
        // Create hand joints visualization
        let jointCount = 0;
        Object.keys(joints).forEach(jointName => {
            const jointData = joints[jointName];
            if (!jointData) return;
            
            // Create joint sphere - make them bigger and more visible
            const jointGeometry = new THREE.SphereGeometry(0.01, 6, 6); // Increased size
            const jointMaterial = new THREE.MeshBasicMaterial({ 
                color: this.getJointColor(jointName),
                transparent: true,
                opacity: 0.9 // More opaque
            });
            const jointMesh = new THREE.Mesh(jointGeometry, jointMaterial);
            
            // Position relative to the avatar's world position
            jointMesh.position.set(
                jointData.position.x,
                jointData.position.y,
                jointData.position.z
            );
            
            jointMesh.quaternion.set(
                jointData.rotation.x,
                jointData.rotation.y,
                jointData.rotation.z,
                jointData.rotation.w
            );
            
            handGroup.add(jointMesh);
            jointCount++;
        });
        
        console.log(`Added ${jointCount} joints to ${handedness} hand for ${clientId}`);
        
        // Connect joints with lines for better hand visualization
        this.createHandSkeleton(handGroup, joints);
        
        // Make sure the hand group is visible
        handGroup.visible = true;
    }

    getJointColor(jointName) {
        // Color code different parts of the hand
        if (jointName.includes('thumb')) return 0xff4444;
        if (jointName.includes('index')) return 0x44ff44;
        if (jointName.includes('middle')) return 0x4444ff;
        if (jointName.includes('ring')) return 0xffff44;
        if (jointName.includes('pinky')) return 0xff44ff;
        if (jointName.includes('wrist')) return 0xffffff;
        return 0x888888;
    }
    
    createHandSkeleton(handGroup, joints) {
        // Define hand bone connections
        const connections = [
            ['wrist', 'thumb-tip'],
            ['wrist', 'index-finger-phalanx-proximal'],
            ['wrist', 'middle-finger-phalanx-proximal'],
            ['wrist', 'ring-finger-phalanx-proximal'],
            ['wrist', 'pinky-finger-phalanx-proximal'],
            ['index-finger-phalanx-proximal', 'index-finger-tip'],
            ['middle-finger-phalanx-proximal', 'middle-finger-tip'],
            ['ring-finger-phalanx-proximal', 'ring-finger-tip'],
            ['pinky-finger-phalanx-proximal', 'pinky-finger-tip']
        ];
        
        let lineCount = 0;
        connections.forEach(([startJoint, endJoint]) => {
            const startData = joints[startJoint];
            const endData = joints[endJoint];
            
            if (startData && endData) {
                const startPos = new THREE.Vector3(
                    startData.position.x,
                    startData.position.y,
                    startData.position.z
                );
                const endPos = new THREE.Vector3(
                    endData.position.x,
                    endData.position.y,
                    endData.position.z
                );
                
                const geometry = new THREE.BufferGeometry().setFromPoints([startPos, endPos]);
                const material = new THREE.LineBasicMaterial({ 
                    color: 0xffffff, // White lines for better visibility
                    transparent: true,
                    opacity: 0.8, // More opaque
                    linewidth: 2 // Thicker lines
                });
                const line = new THREE.Line(geometry, material);
                handGroup.add(line);
                lineCount++;
            }
        });
        
        console.log(`Added ${lineCount} skeleton lines to hand`);
    }
}