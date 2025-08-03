import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRControllerManager } from './vrControllerManager.js';
import { InteractiveObjects } from './interactiveObjects.js';
import { HandTracking } from './handTracking.js';
import { DebugPanel } from './debugPanel.js';
import { SceneManager } from './sceneManager.js';
import { MultiplayerManager } from './multiplayerManager.js';

class VRDemo {
    constructor() {
        this.sceneManager = null;
        this.controllerManager = null;
        this.interactiveObjects = null;
        this.handTracking = null;
        this.debugPanel = null;
        this.multiplayerManager = null;
        this.orbitControls = null;
        
        // Debug tracking
        this.lastInputTime = Date.now();
        this.lastFrameTime = 0;
        
        this.init();
    }

    async init() {
        // Hide debug and controls UI for desktop users by default
        this.setupDesktopUI();
        
        // Initialize scene manager
        this.sceneManager = new SceneManager();
        this.sceneManager.setupScene();
        this.sceneManager.setupLighting();
        this.sceneManager.setupEnvironment();
        this.sceneManager.setupControllers((eventType, index, event) => {
            this.handleControllerEvent(eventType, index, event);
        });
        
        this.setupVR();
        this.setupDesktopControls();
        this.checkWebXRSupport();
        
        // Initialize other modules
        this.controllerManager = new VRControllerManager(this.sceneManager.getControllers());
        this.interactiveObjects = new InteractiveObjects(this.sceneManager.getScene(), this.controllerManager);
        this.handTracking = new HandTracking();
        this.debugPanel = new DebugPanel();
        
        // Initialize multiplayer
        this.multiplayerManager = new MultiplayerManager(
            this.sceneManager.getScene(),
            this.sceneManager.getCamera(),
            this.sceneManager.getRenderer()
        );
        await this.multiplayerManager.initialize();
        
        // Connect multiplayer to interactive objects
        this.interactiveObjects.setMultiplayerManager(this.multiplayerManager);
        
        // Make hand tracker globally accessible for drawing
        window.handTracker = this.handTracking;
        
        this.sceneManager.getRenderer().setAnimationLoop((time, frame) => this.render(time, frame));
    }

    setupDesktopUI() {
        // Hide debug and controls panels for desktop spectators
        const debugPanel = document.getElementById('debug-panel');
        const controlsInfo = document.getElementById('controls-info');
        const infoPanel = document.getElementById('info');
        
        if (debugPanel) debugPanel.classList.add('hidden');
        if (controlsInfo) controlsInfo.classList.add('hidden');
        if (infoPanel) {
            infoPanel.classList.add('desktop-mode');
            // Simplify the info text for desktop spectators
            const title = infoPanel.querySelector('h1');
            const description = infoPanel.querySelector('p');
            if (title) title.textContent = 'VR Multiplayer Paint - Spectator View';
            if (description) description.textContent = 'Watch VR users create art in real-time!';
        }
    }

    setupDesktopControls() {
        // Position camera for better overview of the scene for spectators
        const camera = this.sceneManager.getCamera();
        camera.position.set(0, 3.0, 2.5); // Higher and further back for overview
        camera.lookAt(0, 1.0, -0.3);

        // Add orbit controls for desktop spectators with wider range
        this.orbitControls = new OrbitControls(camera, this.sceneManager.getRenderer().domElement);
        this.orbitControls.target.set(0, 1.0, -0.3); // Look at palette/brush area
        this.orbitControls.enableDamping = true;
        this.orbitControls.dampingFactor = 0.05;
        this.orbitControls.minDistance = 1.0; // Allow closer view
        this.orbitControls.maxDistance = 10.0; // Allow much further back for overview
        this.orbitControls.maxPolarAngle = Math.PI * 0.9; // Allow more vertical movement
        this.orbitControls.update();

        // Disable controls when in VR
        this.sceneManager.getRenderer().xr.addEventListener('sessionstart', () => {
            this.orbitControls.enabled = false;
        });
        
        this.sceneManager.getRenderer().xr.addEventListener('sessionend', () => {
            this.orbitControls.enabled = true;
        });
    }

    handleControllerEvent(eventType, index, event) {
        switch (eventType) {
            case 'selectstart':
                // Only log since no interactive objects
                console.log(`Controller ${index} select start - no objects to interact with`);
                break;
            case 'selectend':
                console.log(`Controller ${index} select end`);
                break;
            case 'squeezestart':
            case 'squeezeend':
                // Handle squeeze events if needed
                break;
        }
    }

    setupVR() {
        const vrButton = VRButton.createButton(this.sceneManager.getRenderer());
        document.body.appendChild(vrButton);
        
        // Add session event listeners
        this.sceneManager.getRenderer().xr.addEventListener('sessionstart', () => {
            // Show debug panels when entering VR
            const debugPanel = document.getElementById('debug-panel');
            const controlsInfo = document.getElementById('controls-info');
            const infoPanel = document.getElementById('info');
            
            if (debugPanel) debugPanel.classList.remove('hidden');
            if (controlsInfo) controlsInfo.classList.remove('hidden');
            if (infoPanel) {
                infoPanel.classList.remove('desktop-mode');
                // Restore original VR text
                const title = infoPanel.querySelector('h1');
                const description = infoPanel.querySelector('p');
                if (title) title.textContent = 'WebXR VR Multiplayer Paint';
                if (description) description.textContent = 'Enter VR or use mouse/touch to paint with others!';
            }
            
            this.debugPanel.updateSessionStatus('VR Session Active');
            this.multiplayerManager.updateVRMode(true);
            console.log('VR Session Started');
        });
        
        this.sceneManager.getRenderer().xr.addEventListener('sessionend', () => {
            // Hide debug panels when exiting VR
            const debugPanel = document.getElementById('debug-panel');
            const controlsInfo = document.getElementById('controls-info');
            const infoPanel = document.getElementById('info');
            
            if (debugPanel) debugPanel.classList.add('hidden');
            if (controlsInfo) controlsInfo.classList.add('hidden');
            if (infoPanel) {
                infoPanel.classList.add('desktop-mode');
                // Restore spectator text
                const title = infoPanel.querySelector('h1');
                const description = infoPanel.querySelector('p');
                if (title) title.textContent = 'VR Multiplayer Paint - Spectator View';
                if (description) description.textContent = 'Watch VR users create art in real-time!';
            }
            
            this.debugPanel.updateSessionStatus('VR Session Ended');
            this.multiplayerManager.updateVRMode(false);
            console.log('VR Session Ended');
        });
    }

    checkWebXRSupport() {
        const statusEl = document.getElementById('status');
        
        if ('xr' in navigator) {
            navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
                if (supported) {
                    statusEl.textContent = 'WebXR VR supported';
                    statusEl.className = 'supported';
                } else {
                    statusEl.textContent = 'WebXR VR not supported';
                    statusEl.className = 'not-supported';
                }
            });
        } else {
            statusEl.textContent = 'WebXR not available';
            statusEl.className = 'not-supported';
        }
    }

    render(time, frame) {
        // Calculate delta time
        const deltaTime = this.lastFrameTime > 0 ? (time - this.lastFrameTime) / 1000 : 0;
        this.lastFrameTime = time;

        // Update orbit controls in desktop mode
        if (this.orbitControls && this.orbitControls.enabled) {
            this.orbitControls.update();
        }

        if (frame) {
            // Update debug panel
            this.debugPanel.update(frame, this.sceneManager.getRenderer().xr);
            
            // Update controller manager
            this.controllerManager.update(frame, this.sceneManager.getRenderer().xr);
            
            // Update hand tracking (for drawing only)
            this.handTracking.update(frame, this.sceneManager.getRenderer().xr, this.interactiveObjects);
            
            // Update interactive objects (including drawing)
            this.interactiveObjects.update(time);
            
            // Update player position for multiplayer
            const camera = this.sceneManager.getCamera();
            this.multiplayerManager.updatePlayerPosition(
                { x: camera.position.x, y: camera.position.y, z: camera.position.z },
                { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z }
            );
        } else {
            // Desktop mode - still update multiplayer
            this.interactiveObjects.update(time);
            
            const camera = this.sceneManager.getCamera();
            this.multiplayerManager.updatePlayerPosition(
                { x: camera.position.x, y: camera.position.y, z: camera.position.z },
                { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z }
            );
        }

        this.sceneManager.getRenderer().render(this.sceneManager.getScene(), this.sceneManager.getCamera());
    }
}

// Initialize the demo
new VRDemo();