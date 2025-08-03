import * as THREE from 'three';

export class AvatarManager {
    constructor(scene) {
        this.scene = scene;
        this.playerAvatars = new Map();
    }

    updatePlayerAvatars(presence, peers, currentClientId) {
        // Update avatars for all connected players
        Object.keys(presence).forEach(clientId => {
            if (clientId === currentClientId) return; // Skip self
            
            const playerData = presence[clientId];
            const peerData = peers[clientId];
            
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

    getPlayerAvatar(clientId) {
        return this.playerAvatars.get(clientId);
    }

    hasPlayerAvatar(clientId) {
        return this.playerAvatars.has(clientId);
    }
}