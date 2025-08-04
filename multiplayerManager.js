import { AvatarManager } from './avatarManager.js';
import { HandVisualization } from './handVisualization.js';
import { DesktopControls } from './desktopControls.js';
import { DrawingSync } from './drawingSync.js';

export class MultiplayerManager {
    constructor(scene, camera, renderer, interactiveObjects) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.interactiveObjects = interactiveObjects;
        this.room = null;
        this.isVRMode = false;
        this.localPlayerPosition = { x: 0, y: 1.6, z: 5 };
        this.localPlayerRotation = { x: 0, y: 0, z: 0 };
        
        // Hand tracking for multiplayer
        this.handUpdateInterval = 16; // Increased frequency to 16ms (~60fps)
        this.lastHandBroadcast = new Map(); // Per-hand broadcast tracking instead of global
        
        // Initialize modules
        this.avatarManager = new AvatarManager(scene);
        this.handVisualization = new HandVisualization();
        this.desktopControls = new DesktopControls(renderer, camera);
        this.drawingSync = new DrawingSync();
        
        // Connect desktop controls to drawing sync
        this.desktopControls.setDrawingCallback((action, position) => {
            this.handleDesktopDrawing(action, position);
        });
    }

    async initialize() {
        try {
            this.room = new WebsimSocket();
            await this.room.initialize();
            
            document.getElementById('multiplayer-status').textContent = `Connected! ID: ${this.room.clientId.slice(0, 6)}`;
            
            console.log('Multiplayer initialized. Client ID:', this.room.clientId);
            
            // Create local player's tools
            this.interactiveObjects.setMultiplayerManager(this);
            this.interactiveObjects.createPlayerTools(this.room.clientId, this.room.peers[this.room.clientId]?.username || 'Me');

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
                this.handlePresenceUpdate(presence);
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
                        this.avatarManager.removePlayerAvatar(data.clientId);
                        this.interactiveObjects.removePlayerTools(data.clientId);
                        break;
                    case "strokeStart":
                        this.drawingSync.handleRemoteStrokeStart(data, this.room);
                        break;
                    case "strokePoint":
                        this.drawingSync.handleRemoteStrokePoint(data, this.room);
                        break;
                    case "strokeEnd":
                        this.drawingSync.handleRemoteStrokeEnd(data, this.room);
                        break;
                    case "handTracking":
                        this.handVisualization.handleRemoteHandTracking(data, this.avatarManager, this.room);
                        break;
                    case "objectUpdate":
                        if (data.clientId !== this.room.clientId) {
                             this.interactiveObjects.updateRemoteObject(data);
                        }
                        break;
                }
            };
            
            // Listen for local hand tracking data (both VR and mobile)
            document.addEventListener('handTrackingData', (event) => {
                console.log('Broadcasting hand tracking data:', event.detail);
                this.broadcastHandTracking(event.detail);
            });

        } catch (error) {
            console.error('Failed to initialize multiplayer:', error);
            document.getElementById('multiplayer-status').textContent = `Connection failed!`;
        }
    }

    handlePresenceUpdate(presence) {
        this.avatarManager.updatePlayerAvatars(presence, this.room.peers, this.room.clientId);
        
        // Manage player tools based on presence
        Object.keys(presence).forEach(clientId => {
            if (clientId !== this.room.clientId && !this.interactiveObjects.hasPlayerTools(clientId)) {
                const username = this.room.peers[clientId]?.username || `User_${clientId.slice(-4)}`;
                const playerData = presence[clientId];
                this.interactiveObjects.createPlayerTools(clientId, username, playerData.position);
            }
        });

        // Remove tools for players who are no longer present
        this.interactiveObjects.getPlayerToolIds().forEach(clientId => {
            if (clientId !== this.room.clientId && !presence[clientId]) {
                this.interactiveObjects.removePlayerTools(clientId);
            }
        });
    }

    setupDesktopControls() {
        this.desktopControls.setupDesktopControls();
    }

    handleDesktopDrawing(action, position) {
        if (!this.isVRMode) {
            // Check if brush is enabled through interactive objects
            const interactiveObjects = this.scene.children.find(child => child.userData?.type === 'interactiveObjects');
            
            switch (action) {
                case 'start':
                    this.drawingSync.broadcastStrokeStart(this.room, position, 0xff0000);
                    break;
                case 'continue':
                    this.drawingSync.broadcastStrokePoint(this.room, position);
                    break;
                case 'end':
                    this.drawingSync.broadcastStrokeEnd(this.room);
                    break;
            }
        }
    }

    updateVRMode(isVR) {
        this.isVRMode = isVR;
        
        // Update presence
        this.room.updatePresence({
            isVR: isVR
        });
        
        console.log(`VR mode updated to: ${isVR}`);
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

    broadcastObjectUpdate(type, position, quaternion) {
        if (!this.room) return;

        this.room.send({
            type: 'objectUpdate',
            clientId: this.room.clientId,
            objectType: type,
            position: { x: position.x, y: position.y, z: position.z },
            quaternion: { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }
        });
    }

    broadcastStrokeStart(position, color, strokeId) {
        this.drawingSync.broadcastStrokeStart(this.room, position, color);
    }

    broadcastStrokePoint(position) {
        this.drawingSync.broadcastStrokePoint(this.room, position);
    }

    broadcastStrokeEnd() {
        this.drawingSync.broadcastStrokeEnd(this.room);
    }

    handleSharedDrawing(roomState) {
        // Handle shared drawing state updates if needed
        // For now, we're using events for real-time drawing sync
    }

    broadcastHandTracking(handData) {
        if (!this.room) return;
        
        const now = Date.now();
        const lastBroadcast = this.lastHandBroadcast.get(handData.handedness) || 0;
        if (now - lastBroadcast < this.handUpdateInterval) return;
        
        console.log(`[MULTIPLAYER] Broadcasting ${handData.handedness} hand data with ${handData.validJointCount} joints from ${handData.source || 'VR'} to ${Object.keys(this.room.peers).length - 1} other clients`);
        
        this.room.send({
            type: "handTracking",
            handedness: handData.handedness,
            joints: handData.joints,
            clientId: this.room.clientId,
            timestamp: handData.timestamp,
            validJointCount: handData.validJointCount,
            username: this.room.peers[this.room.clientId]?.username || 'Unknown',
            source: handData.source || 'VR'
        });
        
        this.lastHandBroadcast.set(handData.handedness, now);
    }
}