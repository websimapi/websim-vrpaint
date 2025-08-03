import * as THREE from 'three';

export class HandVisualization {
    constructor() {
        this.remoteHandData = new Map();
    }

    handleRemoteHandTracking(data, avatarManager, room) {
        if (data.clientId === room.clientId) return;
        
        console.log(`[MULTIPLAYER] Received remote hand tracking from ${data.username} (${data.clientId}): ${data.handedness} hand with ${data.validJointCount} joints`);
        
        // Store remote hand data
        if (!this.remoteHandData.has(data.clientId)) {
            this.remoteHandData.set(data.clientId, {});
        }
        
        this.remoteHandData.get(data.clientId)[data.handedness] = {
            joints: data.joints,
            timestamp: data.timestamp,
            validJointCount: data.validJointCount
        };
        
        // Update hand visualization for this player
        this.updatePlayerHandVisualization(data.clientId, data.handedness, data.joints, avatarManager, room);
    }

    updatePlayerHandVisualization(clientId, handedness, joints, avatarManager, room) {
        let avatar = avatarManager.getPlayerAvatar(clientId);
        
        // If no avatar exists yet, create a basic one for hand tracking
        if (!avatar) {
            console.log(`[HAND VIZ] No avatar found for ${clientId}, creating basic avatar for hand tracking`);
            const peerData = room.peers[clientId];
            const username = peerData ? peerData.username : `User_${clientId.slice(-4)}`;
            avatar = avatarManager.createPlayerAvatar(username, true); // Assume VR for hand tracking
            avatarManager.playerAvatars.set(clientId, avatar);
            avatarManager.scene.add(avatar);
        }
        
        console.log(`[HAND VIZ] Updating ${handedness} hand visualization for ${clientId} with ${Object.keys(joints).length} joints`);
        
        const handGroupName = `${handedness}Hand`;
        let handGroup = avatar.getObjectByName(handGroupName);
        
        if (!handGroup) {
            handGroup = new THREE.Group();
            handGroup.name = handGroupName;
            avatar.add(handGroup);
            console.log(`[HAND VIZ] Created new hand group: ${handGroupName} for ${clientId}`);
        }
        
        // Clear existing hand visualization
        handGroup.clear();
        
        // Get wrist position as reference point for relative positioning
        const wristJoint = joints['wrist'];
        if (!wristJoint) {
            console.log(`[HAND VIZ] No wrist joint found for ${handedness} hand of ${clientId}`);
            return;
        }
        
        const wristPosition = new THREE.Vector3(
            wristJoint.position.x,
            wristJoint.position.y,
            wristJoint.position.z
        );
        
        // Create hand joints visualization with relative positioning
        let jointCount = 0;
        Object.keys(joints).forEach(jointName => {
            const jointData = joints[jointName];
            if (!jointData) return;
            
            // Create joint sphere - make them visible
            const jointGeometry = new THREE.SphereGeometry(0.008, 8, 8);
            const jointMaterial = new THREE.MeshBasicMaterial({ 
                color: this.getJointColor(jointName),
                transparent: true,
                opacity: 0.9
            });
            const jointMesh = new THREE.Mesh(jointGeometry, jointMaterial);
            
            // Position relative to wrist
            const worldPos = new THREE.Vector3(
                jointData.position.x,
                jointData.position.y,
                jointData.position.z
            );
            
            // Convert to local space relative to avatar
            avatar.worldToLocal(worldPos);
            jointMesh.position.copy(worldPos);
            
            // Apply rotation
            jointMesh.quaternion.set(
                jointData.rotation.x,
                jointData.rotation.y,
                jointData.rotation.z,
                jointData.rotation.w
            );
            
            handGroup.add(jointMesh);
            jointCount++;
        });
        
        console.log(`[HAND VIZ] Added ${jointCount} joints to ${handedness} hand for ${clientId}`);
        
        // Connect joints with lines for better hand visualization
        this.createHandSkeleton(handGroup, joints, avatar);
        
        // Make sure the hand group is visible and properly positioned
        handGroup.visible = true;
        
        // Position the hand group relative to avatar
        if (wristJoint) {
            const localWrist = new THREE.Vector3(
                wristJoint.position.x,
                wristJoint.position.y,
                wristJoint.position.z
            );
            avatar.worldToLocal(localWrist);
            handGroup.position.copy(localWrist);
        }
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
    
    createHandSkeleton(handGroup, joints, avatar) {
        // Enhanced hand bone connections for better visualization
        const connections = [
            // Thumb chain
            ['wrist', 'thumb-metacarpal'],
            ['thumb-metacarpal', 'thumb-phalanx-proximal'],
            ['thumb-phalanx-proximal', 'thumb-phalanx-distal'],
            ['thumb-phalanx-distal', 'thumb-tip'],
            
            // Index finger chain
            ['wrist', 'index-finger-metacarpal'],
            ['index-finger-metacarpal', 'index-finger-phalanx-proximal'],
            ['index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate'],
            ['index-finger-phalanx-intermediate', 'index-finger-phalanx-distal'],
            ['index-finger-phalanx-distal', 'index-finger-tip'],
            
            // Middle finger chain
            ['wrist', 'middle-finger-metacarpal'],
            ['middle-finger-metacarpal', 'middle-finger-phalanx-proximal'],
            ['middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate'],
            ['middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal'],
            ['middle-finger-phalanx-distal', 'middle-finger-tip'],
            
            // Ring finger chain
            ['wrist', 'ring-finger-metacarpal'],
            ['ring-finger-metacarpal', 'ring-finger-phalanx-proximal'],
            ['ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate'],
            ['ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal'],
            ['ring-finger-phalanx-distal', 'ring-finger-tip'],
            
            // Pinky finger chain
            ['wrist', 'pinky-finger-metacarpal'],
            ['pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal'],
            ['pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate'],
            ['pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal'],
            ['pinky-finger-phalanx-distal', 'pinky-finger-tip'],
            
            // Fallback connections for basic visualization if detailed joints aren't available
            ['wrist', 'thumb-tip'],
            ['wrist', 'index-finger-tip'],
            ['wrist', 'middle-finger-tip'],
            ['wrist', 'ring-finger-tip'],
            ['wrist', 'pinky-finger-tip']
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
                
                // Convert to local space
                avatar.worldToLocal(startPos);
                avatar.worldToLocal(endPos);
                
                const geometry = new THREE.BufferGeometry().setFromPoints([startPos, endPos]);
                const material = new THREE.LineBasicMaterial({ 
                    color: 0xffffff,
                    transparent: true,
                    opacity: 0.7,
                    linewidth: 1
                });
                const line = new THREE.Line(geometry, material);
                handGroup.add(line);
                lineCount++;
            }
        });
        
        console.log(`[HAND VIZ] Added ${lineCount} skeleton lines to hand`);
    }
}