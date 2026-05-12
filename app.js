// --- State Management & Persistence ---
const STORAGE_KEY = 'smartParkData';
let floors = [];
let isAdminMode = false;
let activeFloorId = null;
let activeSlotData = null; // { floor, slot }

// Timer registry to clear timeouts if admin overrides a booking manually
const bookingTimers = {};

// Load or initialize data
function loadData() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
        floors = JSON.parse(saved);
        // Resume active bookings
        checkActiveBookings();
    } else {
        // Default Data
        floors = [
            {
                id: 'floor-' + Date.now(),
                name: 'Floor 1',
                slots: [
                    { id: 's1', label: 'A1', status: 'empty', expiresAt: null },
                    { id: 's2', label: 'A2', status: 'occupied', expiresAt: null },
                    { id: 's3', label: 'A3', status: 'reserved', expiresAt: Date.now() + 600000 } // 10 mins
                ]
            }
        ];
        saveData();
        checkActiveBookings();
    }
}

function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(floors));
    updateGlobalDashboard();
    if (activeFloorId) renderMap(activeFloorId);
}

// Automatically expire bookings
function checkActiveBookings() {
    const now = Date.now();
    let dataChanged = false;

    floors.forEach(floor => {
        floor.slots.forEach(slot => {
            if (slot.status === 'reserved' && slot.expiresAt) {
                if (now >= slot.expiresAt) {
                    slot.status = 'empty';
                    slot.expiresAt = null;
                    dataChanged = true;
                } else {
                    // Schedule timer for remaining time
                    scheduleBookingExpiration(slot, slot.expiresAt - now);
                }
            }
        });
    });

    if (dataChanged) saveData();
}

function scheduleBookingExpiration(slot, delayMs) {
    if (bookingTimers[slot.id]) clearTimeout(bookingTimers[slot.id]);
    bookingTimers[slot.id] = setTimeout(() => {
        slot.status = 'empty';
        slot.expiresAt = null;
        saveData();
    }, delayMs);
}

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    loadData();
    initClock();
    setupModeToggle();
    setupNavigation();
    setupFloorSelectors();
    setupModals();
    setupAdminForms();
    
    // Initial Render
    if (floors.length > 0) {
        activeFloorId = floors[0].id;
        renderMap(activeFloorId);
        populateAdminSelectors();
        renderAdminFloorList();
        renderAdminSlotList(activeFloorId);
    }
    updateGlobalDashboard();
});

// Clock
function initClock() {
    const timeDisplay = document.getElementById('current-time');
    setInterval(() => {
        timeDisplay.innerText = new Date().toLocaleTimeString([], { hour12: false });
    }, 1000);
}

// Mode Toggle
function setupModeToggle() {
    const toggle = document.getElementById('mode-switch');
    const label = document.getElementById('current-mode-label');
    
    toggle.addEventListener('change', (e) => {
        isAdminMode = e.target.checked;
        label.innerText = isAdminMode ? 'Admin Mode' : 'User Mode';
        
        if (isAdminMode) {
            document.body.classList.add('admin-mode');
        } else {
            document.body.classList.remove('admin-mode');
            // If viewing admin panel, kick them back to dashboard
            const adminSection = document.getElementById('admin-panel');
            if (adminSection.classList.contains('active')) {
                document.querySelector('[data-target="dashboard"]').click();
            }
        }
    });
}

// Navigation
function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.view-section');
    const pageTitle = document.getElementById('page-title');
    const pageSubtitle = document.getElementById('page-subtitle');
    
    const subtitles = {
        'dashboard': 'Real-time status of your parking infrastructure.',
        'map': 'Select a floor to view availability or make a booking.',
        'admin-panel': 'Manage floors, areas, and individual parking slots.'
    };

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            navItems.forEach(n => n.classList.remove('active'));
            item.classList.add('active');

            const targetId = item.getAttribute('data-target');
            sections.forEach(s => s.classList.remove('active'));
            document.getElementById(targetId).classList.add('active');

            pageTitle.innerText = item.querySelector('span').innerText;
            pageSubtitle.innerText = subtitles[targetId];

            if(targetId === 'map' && floors.length > 0) renderMap(activeFloorId || floors[0].id);
        });
    });
}

// --- Dashboard Logic ---
function updateGlobalDashboard() {
    let t = 0, e = 0, o = 0, r = 0;
    
    floors.forEach(floor => {
        t += floor.slots.length;
        floor.slots.forEach(slot => {
            if(slot.status === 'empty') e++;
            else if(slot.status === 'occupied') o++;
            else if(slot.status === 'reserved') r++;
        });
    });

    document.getElementById('global-total').innerText = t;
    document.getElementById('global-empty').innerText = e;
    document.getElementById('global-occupied').innerText = o;
    document.getElementById('global-reserved').innerText = r;
}

// --- Map View Logic ---
function setupFloorSelectors() {
    const mapSelect = document.getElementById('floor-select');
    
    mapSelect.addEventListener('change', (e) => {
        activeFloorId = e.target.value;
        renderMap(activeFloorId);
    });
}

function renderMap(floorId) {
    const mapSelect = document.getElementById('floor-select');
    mapSelect.innerHTML = '';
    floors.forEach(f => {
        const option = document.createElement('option');
        option.value = f.id;
        option.innerText = f.name;
        if(f.id === floorId) option.selected = true;
        mapSelect.appendChild(option);
    });

    const floor = floors.find(f => f.id === floorId);
    if (!floor) return;

    let e = 0, o = 0, r = 0;
    const layout = document.getElementById('parking-layout');
    layout.innerHTML = '';

    floor.slots.forEach(slot => {
        if(slot.status === 'empty') e++;
        else if(slot.status === 'occupied') o++;
        else if(slot.status === 'reserved') r++;

        const slotEl = document.createElement('div');
        slotEl.className = `slot-box status-${slot.status}`;
        
        const labelEl = document.createElement('span');
        labelEl.innerText = slot.label;
        
        const iconEl = document.createElement('i');
        if(slot.status === 'occupied') iconEl.className = 'fas fa-car';
        else if(slot.status === 'reserved') iconEl.className = 'fas fa-clock';
        else iconEl.className = 'fas fa-parking';

        slotEl.appendChild(labelEl);
        slotEl.appendChild(iconEl);

        slotEl.addEventListener('click', () => handleSlotClick(floor, slot));
        layout.appendChild(slotEl);
    });

    document.getElementById('area-empty-count').innerText = e;
    document.getElementById('area-occupied-count').innerText = o;
    document.getElementById('area-reserved-count').innerText = r;
}

function handleSlotClick(floor, slot) {
    activeSlotData = { floor, slot };
    if (isAdminMode) {
        openAdminOverrideModal(slot);
    } else {
        if (slot.status === 'empty') {
            openBookingModal(slot);
        } else {
            alert('This slot is currently ' + slot.status + ' and cannot be booked.');
        }
    }
}

// --- Modals Logic ---
function setupModals() {
    const closeBtns = document.querySelectorAll('.close-modal');
    closeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active'));
        });
    });

    // Booking Submit
    const bookingForm = document.getElementById('booking-form');
    bookingForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const durationMins = parseInt(document.getElementById('booking-duration').value);
        if(!activeSlotData || durationMins < 1) return;

        const slot = activeSlotData.slot;
        slot.status = 'reserved';
        slot.expiresAt = Date.now() + (durationMins * 60000);
        
        scheduleBookingExpiration(slot, durationMins * 60000);
        saveData();
        
        document.getElementById('booking-modal').classList.remove('active');
    });

    // Admin Override Buttons
    const overrideBtns = document.querySelectorAll('.status-btn');
    overrideBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            if(!activeSlotData) return;
            const status = e.target.getAttribute('data-status');
            const slot = activeSlotData.slot;
            
            // Clear existing timers if overridden
            if (bookingTimers[slot.id]) {
                clearTimeout(bookingTimers[slot.id]);
                delete bookingTimers[slot.id];
            }
            
            slot.status = status;
            if(status !== 'reserved') slot.expiresAt = null;
            // Note: If admin sets to reserved manually, it's indefinite until overridden again.
            
            saveData();
            document.getElementById('override-modal').classList.remove('active');
        });
    });
}

function openBookingModal(slot) {
    document.getElementById('book-slot-name').innerText = slot.label;
    document.getElementById('booking-duration').value = 60;
    document.getElementById('booking-modal').classList.add('active');
}

function openAdminOverrideModal(slot) {
    document.getElementById('override-slot-name').innerText = slot.label;
    document.getElementById('override-modal').classList.add('active');
}

// --- Admin Panel Logic ---
function setupAdminForms() {
    const addFloorForm = document.getElementById('add-floor-form');
    addFloorForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const nameInput = document.getElementById('new-floor-name');
        if(!nameInput.value) return;

        const newFloor = {
            id: 'floor-' + Date.now(),
            name: nameInput.value,
            slots: []
        };
        floors.push(newFloor);
        saveData();
        
        nameInput.value = '';
        activeFloorId = newFloor.id;
        populateAdminSelectors();
        renderAdminFloorList();
        renderAdminSlotList(activeFloorId);
    });

    const addSlotForm = document.getElementById('add-slot-form');
    addSlotForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const floorSelect = document.getElementById('slot-floor-select');
        const nameInput = document.getElementById('new-slot-name');
        
        if(!floorSelect.value || !nameInput.value) return;

        const targetFloor = floors.find(f => f.id === floorSelect.value);
        if(targetFloor) {
            targetFloor.slots.push({
                id: 'slot-' + Date.now(),
                label: nameInput.value,
                status: 'empty',
                expiresAt: null
            });
            saveData();
            nameInput.value = '';
            renderAdminSlotList(targetFloor.id);
        }
    });

    // Handle slot floor selector change
    const slotFloorSelect = document.getElementById('slot-floor-select');
    slotFloorSelect.addEventListener('change', (e) => {
        renderAdminSlotList(e.target.value);
    });
}

function populateAdminSelectors() {
    const slotFloorSelect = document.getElementById('slot-floor-select');
    slotFloorSelect.innerHTML = '';
    floors.forEach(f => {
        const option = document.createElement('option');
        option.value = f.id;
        option.innerText = f.name;
        if(f.id === activeFloorId) option.selected = true;
        slotFloorSelect.appendChild(option);
    });
}

function renderAdminFloorList() {
    const list = document.getElementById('admin-floor-list');
    list.innerHTML = '';
    if (floors.length === 0) {
        list.innerHTML = '<li class="empty-state">No floors added yet.</li>';
        return;
    }

    floors.forEach(floor => {
        const li = document.createElement('li');
        li.innerHTML = `
            <span><strong>${floor.name}</strong> (${floor.slots.length} slots)</span>
            <button class="delete-btn" onclick="deleteFloor('${floor.id}')"><i class="fas fa-trash"></i></button>
        `;
        list.appendChild(li);
    });
}

function renderAdminSlotList(floorId) {
    const list = document.getElementById('admin-slot-list');
    list.innerHTML = '';
    const floor = floors.find(f => f.id === floorId);
    
    if(!floor) {
        list.innerHTML = '<li class="empty-state">Select a floor to manage its slots.</li>';
        return;
    }

    if(floor.slots.length === 0) {
        list.innerHTML = '<li class="empty-state">No slots in this floor. Add one above.</li>';
        return;
    }

    floor.slots.forEach(slot => {
        const li = document.createElement('li');
        li.innerHTML = `
            <span>Slot: <strong>${slot.label}</strong> <small>(${slot.status})</small></span>
            <button class="delete-btn" onclick="deleteSlot('${floor.id}', '${slot.id}')"><i class="fas fa-trash"></i></button>
        `;
        list.appendChild(li);
    });
}

// Global scope for onclick handlers in dynamically generated HTML
window.deleteFloor = function(id) {
    if(confirm('Delete this floor and ALL its slots?')) {
        floors = floors.filter(f => f.id !== id);
        if(activeFloorId === id) {
            activeFloorId = floors.length > 0 ? floors[0].id : null;
        }
        saveData();
        populateAdminSelectors();
        renderAdminFloorList();
        renderAdminSlotList(activeFloorId);
    }
};

window.deleteSlot = function(floorId, slotId) {
    if(confirm('Delete this slot?')) {
        const floor = floors.find(f => f.id === floorId);
        if(floor) {
            floor.slots = floor.slots.filter(s => s.id !== slotId);
            saveData();
            renderAdminSlotList(floorId);
            renderAdminFloorList(); // Update the slot count in the floor list
        }
    }
};
