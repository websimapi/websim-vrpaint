export class DrawingSync {
    constructor() {
        this.currentStrokeId = null;
    }

    broadcastStrokeStart(room, position, color) {
        this.currentStrokeId = `${room.clientId}_${Date.now()}`;
        
        room.send({
            type: "strokeStart",
            strokeId: this.currentStrokeId,
            position: { x: position.x, y: position.y, z: position.z },
            color,
            clientId: room.clientId,
            username: room.peers[room.clientId]?.username || 'Unknown'
        });

        // Update local presence
        room.updatePresence({
            drawing: true,
            currentStroke: this.currentStrokeId
        });
    }

    broadcastStrokePoint(room, position) {
        room.send({
            type: "strokePoint",
            position: { x: position.x, y: position.y, z: position.z },
            clientId: room.clientId
        });
    }

    broadcastStrokeEnd(room) {
        room.send({
            type: "strokeEnd",
            clientId: room.clientId
        });

        // Update local presence
        room.updatePresence({
            drawing: false,
            currentStroke: null
        });

        this.currentStrokeId = null;
    }

    handleRemoteStrokeStart(data, room) {
        if (data.clientId === room.clientId) return;
        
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

    handleRemoteStrokePoint(data, room) {
        if (data.clientId === room.clientId) return;
        
        // Add point to remote stroke
        document.dispatchEvent(new CustomEvent('remoteStrokePoint', {
            detail: {
                position: data.position,
                clientId: data.clientId
            }
        }));
    }

    handleRemoteStrokeEnd(data, room) {
        if (data.clientId === room.clientId) return;
        
        // Finish remote stroke
        document.dispatchEvent(new CustomEvent('remoteStrokeEnd', {
            detail: {
                clientId: data.clientId
            }
        }));
    }
}