export class MultiplayerManager {
    constructor(scene, camera, renderer) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.room = null;
        this.playerAvatars = new Map();
        this.isVRMode = false;
        this.localPlayerPosition = { x: 0, y: 1.6, z: 0 };
        this.localPlayerRotation = { x: 0, y: 0, z: 0 };
    }

    async initialize() {
        try {
            this.room = new WebsimSocket();
            await this.room.initialize();
            
            console.log('Multiplayer initialized. Client ID:', this.room.clientId);
            
            // Set initial presence - desktop users are spectators
            this.room.updatePresence({
                position: this.localPlayerPosition,
                rotation: this.localPlayerRotation,
                isVR: this.isVRMode,
                isSpectator: !this.isVRMode, // Desktop users are spectators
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
                }
            };

        } catch (error) {
            console.error('Failed to initialize multiplayer:', error);
        }
    }

    handleRemoteStrokeStart(data) {
        // Desktop users can see all remote strokes (including from VR users)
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
        // Desktop users can see all remote stroke points
        document.dispatchEvent(new CustomEvent('remoteStrokePoint', {
            detail: {
                position: data.position,
                clientId: data.clientId
            }
        }));
    }

    handleRemoteStrokeEnd(data) {
        // Desktop users can see remote stroke endings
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
            // Create new avatar - show different visual for spectators vs VR users
            avatar = this.createPlayerAvatar(peerData.username, playerData.isVR, playerData.isSpectator);
            this.playerAvatars.set(clientId, avatar);
            this.scene.add(avatar);
            console.log(`Created avatar for ${peerData.username} (${playerData.isVR ? 'VR' : playerData.isSpectator ? 'Spectator' : 'Desktop'})`);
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

        // Update drawing indicator (only VR users can draw now)
        const drawingIndicator = avatar.getObjectByName('drawingIndicator');
        if (drawingIndicator) {
            drawingIndicator.visible = (playerData.drawing || false) && playerData.isVR;
        }
    }

    createPlayerAvatar(username, isVR, isSpectator = false) {
        const avatarGroup = new THREE.Group();
        
        // Head - different colors for different user types
        const headGeometry = new THREE.SphereGeometry(0.1, 8, 8);
        let headColor = 0x00ff00; // Default green
        if (isVR) {
            headColor = 0x00ff00; // Green for VR users (can draw)
        } else if (isSpectator) {
            headColor = 0x0088ff; // Blue for spectators (desktop)
        }
        const headMaterial = new THREE.MeshBasicMaterial({ color: headColor });
        const head = new THREE.Mesh(headGeometry, headMaterial);
        head.position.y = 0.1;
        avatarGroup.add(head);

        // Body (different for VR vs Spectator)
        if (isVR) {
            // VR user - show headset and controllers
            const headsetGeometry = new THREE.BoxGeometry(0.15, 0.08, 0.1);
            const headsetMaterial = new THREE.MeshBasicMaterial({ color: 0x333333 });
            const headset = new THREE.Mesh(headsetGeometry, headsetMaterial);
            headset.position.y = 0.1;
            avatarGroup.add(headset);
        } else {
            // Spectator - show simple body with different color
            const bodyGeometry = new THREE.CylinderGeometry(0.05, 0.08, 0.3, 8);
            const bodyMaterial = new THREE.MeshBasicMaterial({ color: 0x0088ff });
            const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
            body.position.y = -0.1;
            avatarGroup.add(body);
        }

        // Username label with role indicator
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = 256;
        canvas.height = 64;
        context.fillStyle = 'rgba(0,0,0,0.8)';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = 'white';
        context.font = '18px Arial';
        context.textAlign = 'center';
        const role = isVR ? 'VR' : 'Spectator';
        context.fillText(`${username} (${role})`, canvas.width / 2, canvas.height / 2 + 4);
        
        const labelTexture = new THREE.CanvasTexture(canvas);
        const labelMaterial = new THREE.MeshBasicMaterial({ 
            map: labelTexture, 
            transparent: true 
        });
        const labelGeometry = new THREE.PlaneGeometry(0.6, 0.15);
        const label = new THREE.Mesh(labelGeometry, labelMaterial);
        label.position.y = 0.25;
        avatarGroup.add(label);

        // Drawing indicator (only for VR users)
        if (isVR) {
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
        }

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
            isVR: isVR,
            isSpectator: !isVR // Desktop users are spectators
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

    handleSharedDrawing(roomState) {
        // Handle shared drawing state updates if needed
        // Desktop spectators can see but not create drawings
    }
}