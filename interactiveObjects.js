import * as THREE from 'three';

export class InteractiveObjects {
    constructor(scene, controllerManager) {
        this.scene = scene;
        this.controllerManager = controllerManager;
        this.objects = [];
        
        this.createOptimizedGridTerrain();
    }

    createOptimizedGridTerrain() {
        // Create simple grid terrain - remove the transparent plane that causes z-fighting
        const gridSize = 50; // Smaller grid for better performance
        const divisions = 25; // Fewer divisions
        
        // Create wireframe grid with better colors for VR
        const gridHelper = new THREE.GridHelper(gridSize, divisions, 0x666666, 0x444444);
        gridHelper.position.y = 0;
        this.scene.add(gridHelper);
        
        // Remove the transparent plane entirely to prevent z-fighting artifacts
        // const planeGeometry = new THREE.PlaneGeometry(gridSize, gridSize);
        // const planeMaterial = new THREE.MeshStandardMaterial({ 
        //     color: 0x333333,
        //     roughness: 0.8,
        //     transparent: true,
        //     opacity: 0.3
        // });
        // 
        // const plane = new THREE.Mesh(planeGeometry, planeMaterial);
        // plane.rotation.x = -Math.PI / 2;
        // plane.position.y = -0.01;
        // plane.receiveShadow = true;
        // 
        // this.scene.add(plane);
        
        console.log('Simplified grid terrain created without transparent plane');
    }

    update(time) {
        // No objects to update - empty implementation
    }

    onSelectStart(controllerId) {
        // No objects to select - empty implementation
        console.log(`Controller ${controllerId} select start - no interactive objects`);
    }

    onSelectEnd(controllerId) {
        // No objects to release - empty implementation
    }

    onPinchInteraction(position, handedness) {
        // No objects to interact with - empty implementation
    }

    changeRandomObjectColor() {
        // No objects to change color - empty implementation
    }
}