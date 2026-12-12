<!--

OpenStreetMap Indoor Mapping Component for SMK Museum
=====================================================
This component queries the OpenStreetMap Overpass API to fetch and render real indoor mapping data.
It displays actual room polygons, corridors, doors, and other features mapped by OSM contributors.

Data Source: OpenStreetMap Overpass API (https://overpass-api.de/api/interpreter)
Query: Fetches all indoor=room, indoor=corridor, indoor=door ways around SMK building
Rendering: Uses Leaflet.js to render actual OSM way coordinates as polygons on the map
-->
<template>
  <div class="osm-map-container">
    <div class="map-frame">
      <!-- Map Controls -->
      <div class="map-controls">
        <button @click="resetView" :disabled="!isMapLoaded" class="btn" :aria-label="$t('map.resetView')">{{ $t('map.resetView') }}</button>
        <button
          @click="startPathfinding"
          :disabled="!isMapLoaded || pathfindingStep === 'origin' || pathfindingStep === 'destination'"
          class="btn"
        >
          {{ pathfindingStep === 'complete' ? $t('map.planAnotherRoute') : $t('map.planRoute') }}
        </button>
        <button
          v-if="selectedStartRoom || selectedDestinationRoom"
          @click="cancelPathfinding"
          class="btn btn-secondary"
        >
          {{ $t('map.resetRoute') }}
        </button>
        <form class="room-search-form" role="search" @submit.prevent="searchRoom">
          <input
            v-model="roomSearchQuery"
            class="room-search-input"
            type="search"
            :aria-label="$t('map.roomSearchLabel')"
            :placeholder="$t('map.roomSearchPlaceholder')"
            :disabled="!isMapLoaded"
          />
          <button type="submit" class="btn btn-primary" :disabled="!isMapLoaded">
            {{ $t('map.search') }}
          </button>
          <button
            v-if="searchedRoom"
            type="button"
            class="btn btn-secondary"
            @click="clearRoomHighlight"
          >
            {{ $t('map.clearHighlight') }}
          </button>
        </form>
      </div>
      <p v-if="roomSearchMessage" class="room-search-message" role="status">
        {{ roomSearchMessage }}
      </p>

      <!-- Loading State Overlay -->
      <Transition name="fade">
        <div v-if="isLoading && !errorMessage" class="loading-overlay">
          <p>{{ $t('map.loading') }}</p>
        </div>
      </Transition>

      <!-- Map Display (wrapper for FAB positioning) -->
      <div class="map-wrapper">
        <!-- Building Info Popup -->
        <Transition name="slide-up">
          <div v-if="showBuildingInfo" class="building-info-popup">
            <div class="info-popup-header">
              <h3>{{ $t('map.buildingInformation') }}</h3>
              <button @click="showBuildingInfo = false" class="btn-close" :aria-label="$t('map.closeInfo')">&times;</button>
            </div>
            <div class="info-popup-content">
              <p><strong>{{ $t('map.museum') }}:</strong> SMK - Statens Museum for Kunst</p>
              <p><strong>{{ $t('map.location') }}:</strong> {{ $t('map.city') }}</p>
              <p><strong>{{ $t('map.dataSource') }}:</strong> {{ $t('map.osmIndoor') }}</p>
              <p><strong>{{ $t('map.note') }}:</strong> {{ $t('map.mapNote') }}</p>
            </div>
          </div>
        </Transition>

        <!-- Leaflet map container -->
        <div id="osm-map" :class="{ 'map-display': true, 'disabled': isLoading }"></div>

  <div v-if="showStartOptions" class="route-prompt">
  <div class="start-options">
    <h3>{{ $t('map.chooseStartPoint') }}</h3>

    <button class="btn" @click="useCurrentLocation">
      {{ $t('map.useCurrentLocation') }} ({{ currentRoomName }})
    </button>

    <button class="btn" @click="chooseManualStart">
      {{ $t('map.chooseManualStart') }}
    </button>

    <button class="btn btn-secondary" @click="showStartOptions = false">
      {{ $t('map.cancel') }}
    </button>
  </div>
</div>

        <div v-if="pathfindingStep !== 'idle'" class="route-prompt" role="status" aria-live="polite">
          <p>{{ pathfindingPrompt }}</p>
          <button
            v-if="pathfindingStep === 'origin' || pathfindingStep === 'destination'"
            type="button"
            class="route-prompt-button"
            @click="cancelPathfinding"
          >
            {{ $t('map.cancel') }}
          </button>
        </div>

        <!-- Floor Picker: compact horizontal strip on the left -->
        <div class="level-buttons" role="group" :aria-label="$t('map.selectFloor')" :aria-disabled="!isMapLoaded">
          <span class="level-label">{{ $t('app.map') }}</span>
          <button
            v-for="option in levelOptions"
            :key="option.value"
            type="button"
            class="level-button"
            :class="{ 'is-selected': currentLevel === option.value }"
            :aria-pressed="currentLevel === option.value"
            :disabled="!isMapLoaded"
            @click="selectLevel(option.value)"
          >
            {{ option.label }}
          </button>
        </div>

        <!-- FAB buttons: horizontal group on the right -->
        <div class="fab-stack">
          <button
            @click="toggleBuildingInfo"
            class="fab-button fab-info"
            :class="{ 'is-active': showBuildingInfo }"
            :title="$t('map.buildingInformation')"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
          </button>

          <button
            @click="toggleScanner"
            class="fab-button fab-scanner"
            :class="{ 'is-active': drawerOpen }"
            :title="$t('map.scanQr')"
          >
            <svg v-if="!drawerOpen" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <path :d="cameraIconPath"/>
            </svg>
            <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <path :d="xIconPath"/>
            </svg>
          </button>
        </div>

        <!-- Scanner Drawer Overlay � single Transition handles enter/leave phases declaratively -->
        <Transition name="drawer">
          <Teleport to="body">
            <div v-if="drawerOpen" class="scanner-drawer-overlay" @click.self="closeDrawer">
              <div class="drawer-backdrop"></div>
              <aside class="drawer-panel-inner">
                <!-- Drawer header -->
                <header class="drawer-header">
                  <h3>{{ $t('map.qrScanner') }}</h3>
                  <button type="button" @click.stop="closeDrawer" class="btn-close" :aria-label="$t('map.closeScanner')">&times;</button>
                </header>

                <!-- Drawer body (actual scanner) -->
                <div class="drawer-body">
                  <QRScanner />
                </div>
              </aside>
            </div>
          </Teleport>
        </Transition>
      </div>
    </div>

    <!-- Error Message -->
    <div v-if="errorMessage" class="error-message">
      <p>{{ errorMessage }}</p>
      <button @click="loadOSMData" class="btn btn-secondary">{{ $t('map.retry') }}</button>
    </div>

    <!-- wayfinding Info Panel -->
    <div class="wayfinding-panel">
      <h3>{{ $t('map.currentLocation', { room: currentRoomName }) }}</h3>

      <div v-if="!isInRoom">
        <p>{{ $t('map.scanToSetLocation') }}</p>
        <p><strong>{{ $t('map.museumInfo') }}</strong></p>
        <ul>
          <li>SMK - Statens Museum for Kunst</li>
          <li>{{ $t('map.city') }}</li>
          <li>{{ $t('map.osmIndoor') }}</li>
        </ul>
      </div>

      <div v-else>
        <p>{{ $t('map.youAreHere', { room: currentRoomName }) }}</p>

        <!-- wayfinding Route Display -->
        <div class="route-info" v-if="wayfindingRoute.length > 0">
          <h4>{{ $t('map.nextSteps') }}</h4>
          <ul>
            <li v-for="(room, index) in wayfindingRoute" :key="index">
              {{ room.name }} ({{ $t('map.levelLabel') }} {{ room.level }})
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import L from 'leaflet'
import QRScanner from './QRScanner.vue'
import { useMuseumwayfinding } from '../stores/museumWayfinding.js'
import stairsIconUrl from '../assets/icons/stairs.svg'
import elevatorIconUrl from '../assets/icons/elevator.svg'

const OSM_DATA_CACHE_KEY = 'smk-indoor-data-v2'
const LEGACY_OSM_DATA_CACHE_KEY = 'smk-indoor-data'
const OSM_CACHE_REFRESH_INTERVAL = 24 * 60 * 60 * 1000
const OSM_MAP_BBOX = '12.5760,55.6870,12.5800,55.6900'

export default {
  name: 'OSMMap',
  components: { QRScanner },
  data() {
    return {
      store: useMuseumwayfinding(),
      currentLevel: '1',
      pathfindingStep: 'idle',
      showStartOptions: false,
      selectedStartRoom: null,
      selectedDestinationRoom: null,
      routeWarnings: [],
      roomSearchQuery: '',
      roomSearchMessage: '',
      searchedRoom: null,
      isMapLoaded: false,
      isLoading: true,
      errorMessage: null,
      isComponentActive: true,
      overpassControllers: [],
      drawerOpen: false,
      showBuildingInfo: false,
      indoorWaysRef: [],
      nodeCache: {},
      indoorLayerGroup: null,
      pathfindingRouteLayer: null,
      plannedRouteSegments: [],
      osmMapInstance: null,
      nonInteractiveRoomIds: new Set(['1528606839', '1528606840', '1580154249']),
      levelOptions: [
        { value: '-1', label: '-1' },
        { value: '0', label: '0' },
        { value: '1', label: '1' },
        { value: '2', label: '2' }
      ]
    }
  },
  computed: {
    cameraIconPath() {
      return 'M3 7V5a2 2 0 012-2h2m10 0h2a2 2 0 012 2v2m0 10v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2'
    },
    xIconPath() {
      return 'M6.25 6.3a.75.75 0 011.06 0L12 10.94l4.69-4.68a.75.75 0 011.06 1.06L13.06 12l4.69 4.69a.75.75 0 01-1.06 1.06L12 13.06l-4.69 4.69a.75.75 0 01-1.06-1.06L10.94 12 6.25 7.31a.75.75 0 010-1.06z'
    },
    currentRoomName() {
      const roomName = this.store.getCurrentRoomName(this.store.currentLocation)
      return !roomName || roomName === 'Unknown Room' ? this.$t('map.unknownRoom') : roomName
    },
    wayfindingRoute() {
      return this.store.wayfindingRoute
    },
    pathfindingPrompt() {
      if (this.pathfindingStep === 'origin') return this.$t('map.promptOrigin')
      if (this.pathfindingStep === 'destination') return this.$t('map.promptDestination')
      if (this.pathfindingStep === 'complete') {
        const routeSummary = this.$t('map.routeSelected', { start: this.selectedStartRoom.name, destination: this.selectedDestinationRoom.name })
        const warnings = this.routeWarnings.map(key => this.$t(`map.${key}`)).join(' ')
        return warnings ? `${routeSummary}. ${warnings}` : routeSummary
      }
      return ''
    },
    isInRoom() {
      return this.store.isInRoom
    }
  },
  watch: {
    'store.currentLocation'(roomId) {
      const map = this.osmMapInstance?.map
      const room = this.indoorWaysRef.find(way => String(way.id) === String(roomId))
      if (!room || !this.isMapLoaded || !this.isComponentActive || !map) return

      this.selectLevel(String(room.level - 1))
      this.refreshPathfindingStyles()
      map.fitBounds(L.latLngBounds(room.coordinates), {
        padding: [50, 50],
        maxZoom: 21
      })
    },

    '$i18n.locale'() {
      this.indoorWaysRef.forEach(way => {
        way.layer?.setPopupContent(this.getIndoorPopupContent(way))
      })
    }
  },
  mounted() {
    this.loadOSMData()
  },
  beforeUnmount() {
    this.isComponentActive = false
    this.overpassControllers.forEach(controller => controller.abort())
    this.overpassControllers = []
    const map = this.osmMapInstance?.map
    if (map) {
      try {
        map.stop()
        map.remove()
      } catch(e) {
        console.log('Error removing map:', e)
      }
    }
    this.osmMapInstance = null
    this.indoorLayerGroup = null
    this.pathfindingRouteLayer = null
  },
  methods: {
    toggleScanner() {
      this.drawerOpen = !this.drawerOpen
    },
    closeDrawer() {
      this.drawerOpen = false
    },
    toggleBuildingInfo() {
      this.showBuildingInfo = !this.showBuildingInfo
    },
    switchLevel() {
      if (!this.isComponentActive || !this.isMapLoaded || !this.osmMapInstance?.map) return
      console.log('Switching to level:', this.currentLevel)
      this.updateBuildingDisplayForLevel(this.currentLevel)
      this.renderPathfindingRoute()
    },
    selectLevel(level) {
      this.currentLevel = level
      this.switchLevel()
    },
    startPathfinding() {
      this.selectedStartRoom = null
      this.selectedDestinationRoom = null
      this.searchedRoom = null
      this.roomSearchMessage = ''

      this.clearPathfindingRoute()
      this.refreshPathfindingStyles()

      if (this.store.isInRoom) {
        this.showStartOptions = true
        this.pathfindingStep = 'idle'
      } else {
        this.showStartOptions = false
        this.pathfindingStep = 'origin'
      }
    },

    useCurrentLocation() {
      const currentRoom = this.indoorWaysRef.find(
        way => String(way.id) === this.store.currentLocation
      )

      if (!currentRoom) {
        this.chooseManualStart()
        return
      }

      this.selectedStartRoom = currentRoom
      this.showStartOptions = false
      this.pathfindingStep = 'destination'

      this.selectLevel(String(currentRoom.level - 1))
      this.refreshPathfindingStyles()
    },

    chooseManualStart() {
      this.selectedStartRoom = null
      this.showStartOptions = false
      this.pathfindingStep = 'origin'
      this.refreshPathfindingStyles()
    },

    cancelPathfinding() {
      this.pathfindingStep = 'idle'
      this.selectedStartRoom = null
      this.selectedDestinationRoom = null
      this.clearPathfindingRoute()
      this.refreshPathfindingStyles()
    },
    selectRoomForPathfinding(way) {
      if (
        way.type !== 'room' &&
        !(way.type === 'area' && way.otherTags?.ref)
      ) return

      if (this.pathfindingStep === 'origin') {
        this.selectedStartRoom = way
        this.pathfindingStep = 'destination'
      } else if (this.pathfindingStep === 'destination') {
        this.selectedDestinationRoom = way
        this.pathfindingStep = 'complete'
      } else {
        return
      }

      this.refreshPathfindingStyles()
      if (this.pathfindingStep === 'complete') {
        this.createPathfindingRoute()
      }
    },
    isPathfindingRoom(way) {
      return this.selectedStartRoom?.id === way.id || this.selectedDestinationRoom?.id === way.id
    },
    getWayStyle(way) {
      if (String(way.id) === this.store.currentLocation) {
        return {
          color: '#2563eb',
          fillColor: '#2563eb',
          fillOpacity: 0.4,
          weight: 4
        }
      }
      if (this.selectedDestinationRoom?.id === way.id) {
        return { color: 'var(--smk-accent-strong)', fillColor: 'var(--smk-accent)', fillOpacity: 0.85, weight: 5 }
      }
      if (this.selectedStartRoom?.id === way.id) {
        return { color: 'var(--smk-secondary-strong)', fillColor: 'var(--smk-secondary)', fillOpacity: 0.8, weight: 5 }
      }
      if (this.searchedRoom?.id === way.id) {
        return { color: 'var(--smk-accent-strong)', fillColor: 'var(--smk-accent-strong)', fillOpacity: 0.55, weight: 4 }
      }

      switch (way.type) {
        case 'room':
        case 'area':
          return { color: '#666666', fillColor: '#808080', fillOpacity: 0.3, weight: 2 }
        case 'corridor':
          return { color: 'var(--smk-muted)', fillColor: 'var(--smk-surface)', fillOpacity: 0.15, weight: 1 }
        case 'door':
          return { color: 'var(--smk-ink)', fillColor: 'var(--smk-ink)', fillOpacity: 0.35, weight: 2 }
        default:
          return { color: 'var(--smk-line)', fillColor: 'var(--smk-surface)', fillOpacity: 0.1, weight: 1 }
      }
    },
    createIndoorWayLayer(way) {
      const style = this.getWayStyle(way)
      const layerOptions = {
        ...style,
        interactive: !this.nonInteractiveRoomIds.has(String(way.id))
      }
      let layer

      if (way.type === 'steps' || way.type === 'elevator') {
        const position = way.geometry === 'point'
          ? way.coordinates[0]
          : way.coordinates.reduce(
            ([lat, lon], [nextLat, nextLon]) => [lat + nextLat / way.coordinates.length, lon + nextLon / way.coordinates.length],
            [0, 0]
          )
        const iconUrl = way.type === 'steps' ? stairsIconUrl : elevatorIconUrl
        const featureLabel = way.type === 'steps' ? this.$t('map.featureTypes.steps') : this.$t('map.featureTypes.elevator')

        layer = L.marker(position, {
          interactive: layerOptions.interactive,
          title: way.name,
          alt: featureLabel,
          icon: L.divIcon({
            className: `leaflet-div-icon indoor-facility-marker indoor-facility-marker--${way.type}`,
            html: `<img src="${iconUrl}" alt="" />`,
            iconSize: [36, 36],
            iconAnchor: [18, 18],
            popupAnchor: [0, -18]
          })
        })
      } else {
        layer = way.geometry === 'point'
          ? L.circleMarker(way.coordinates[0], { ...layerOptions, radius: 6 })
          : way.geometry === 'line'
            ? L.polyline(way.coordinates, layerOptions)
            : L.polygon(way.coordinates, layerOptions)
      }

      layer
        .addTo(this.indoorLayerGroup)
        .bindPopup(this.getIndoorPopupContent(way))

      if (typeof layer.setStyle === 'function') {
        layer.on('mouseover', () => {
          if (!this.isPathfindingRoom(way)) {
            layer.setStyle({ fillOpacity: 0.3, weight: 3 })
          }
        })
        layer.on('mouseout', () => {
          layer.setStyle(this.getWayStyle(way))
        })
      }
      layer.on('click', () => this.selectRoomForPathfinding(way))
      way.layer = layer
    },
    getIndoorPopupContent(way) {
      const featureTypeKey = `map.featureTypes.${way.type}`
      const featureType = this.$te(featureTypeKey) ? this.$t(featureTypeKey) : way.type
      return `
        <b>${way.name}</b><br/>
        ${this.$t('map.featureType')}: ${featureType}
      `
    },
    refreshPathfindingStyles() {
      this.indoorWaysRef.forEach(way => {
        if (way.layer && typeof way.layer.setStyle === 'function') {
          way.layer.setStyle(this.getWayStyle(way))
        }
      })
    },
    getFeaturePosition(feature) {
      if (feature.geometry === 'point') return feature.coordinates[0]

      return feature.coordinates.reduce(
        ([lat, lon], [nextLat, nextLon]) => [
          lat + nextLat / feature.coordinates.length,
          lon + nextLon / feature.coordinates.length
        ],
        [0, 0]
      )
    },
    getDistance(firstPosition, secondPosition) {
      return L.latLng(firstPosition[0], firstPosition[1])
        .distanceTo(L.latLng(secondPosition[0], secondPosition[1]))
    },
    findNearestFeature(features, position) {
      if (!features || features.length === 0) return null
      let nearest = null
      for (const feature of features) {
        const distance = this.getDistance(position, this.getFeaturePosition(feature))
        if (!nearest || distance < nearest.distance) {
          nearest = { feature, distance }
        }
      }
      return nearest?.feature || null
    },
    findNearestDoor(level, position) {
      const doors = this.indoorWaysRef.filter(way => way.type === 'door' && this.isFeatureOnLevel(way, level))
      return this.findNearestFeature(doors, position)
    },
    getLevelsBetween(startLevel, destinationLevel) {
      const direction = destinationLevel > startLevel ? 1 : -1
      const levels = []

      for (let level = startLevel; ; level += direction) {
        levels.push(level)
        if (level === destinationLevel) return levels
      }
    },
    findConnectorChain(levels, originPosition) {
      const connectorsOnStartingLevel = this.indoorWaysRef.filter(
        way => ['steps', 'elevator'].includes(way.type) && this.isFeatureOnLevel(way, levels[0])
      )
      const startingConnector = this.findNearestFeature(connectorsOnStartingLevel, originPosition)
      if (!startingConnector) return null

      const chain = [{
        feature: startingConnector,
        level: levels[0],
        position: this.getFeaturePosition(startingConnector),
        type: startingConnector.type
      }]

      for (const level of levels.slice(1)) {
        const previousConnector = chain[chain.length - 1]
        const connectors = this.indoorWaysRef.filter(
          way => ['steps', 'elevator'].includes(way.type) && this.isFeatureOnLevel(way, level)
        )
        const matchingTypeConnectors = connectors.filter(way => way.type === previousConnector.type)
        const connectorCandidates = matchingTypeConnectors.length ? matchingTypeConnectors : connectors
        const connector = this.findNearestFeature(connectorCandidates, previousConnector.position)

        if (!matchingTypeConnectors.length && connectors.length) {
          this.addRouteWarning('missingLevelConnector')
        } else if (!connector) {
          this.addRouteWarning('missingConnectors')
        }

        chain.push(connector
          ? {
              feature: connector,
              level,
              position: this.getFeaturePosition(connector),
              type: connector.type
            }
          : {
              feature: null,
              level,
              position: previousConnector.position,
              type: previousConnector.type
            })
      }

      return chain
    },
    addRouteWarning(message) {
      if (!this.routeWarnings.includes(message)) {
        this.routeWarnings.push(message)
      }
    },
    addPathfindingSegment(level, points) {
      const coordinates = points.filter(Boolean).filter((point, index, allPoints) =>
        index === 0 || this.getDistance(allPoints[index - 1], point) > 0.25
      )
      if (coordinates.length > 1) {
        this.plannedRouteSegments.push({ level, coordinates })
      }
    },
    clearPathfindingRoute() {
      this.plannedRouteSegments = []
      this.routeWarnings = []
      if (this.pathfindingRouteLayer) this.pathfindingRouteLayer.clearLayers()
    },
    renderPathfindingRoute() {
      const map = this.osmMapInstance?.map
      if (!this.isComponentActive || !map || !this.pathfindingRouteLayer) return

      this.pathfindingRouteLayer.clearLayers()
      const osmCurrentLevel = parseInt(this.currentLevel, 10) + 1
      const visibleSegments = this.plannedRouteSegments.filter(
        segment => segment.level === osmCurrentLevel
      )

      visibleSegments.forEach(segment => {
        L.polyline(segment.coordinates, {
          color: 'var(--smk-paper)',
          weight: 12,
          opacity: 0.95,
          interactive: false
        }).addTo(this.pathfindingRouteLayer)

        L.polyline(segment.coordinates, {
          className: 'planned-route-line',
          color: 'var(--smk-accent-strong)',
          weight: 7,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false
        }).addTo(this.pathfindingRouteLayer).bringToFront()
      })

      if (visibleSegments.length) {
        const routePoints = visibleSegments.flatMap(segment => segment.coordinates)
        map.fitBounds(L.latLngBounds(routePoints), {
          padding: [50, 50],
          maxZoom: 21
        })
      }
    },
    async createPathfindingRoute() {
      const startRoom = this.selectedStartRoom
      const destinationRoom = this.selectedDestinationRoom
      if (!startRoom || !destinationRoom) return

      this.clearPathfindingRoute()
      this.addRouteWarning('estimatedRoute')
      const startLevel = startRoom.level
      const destinationLevel = destinationRoom.level
      const startPosition = this.getFeaturePosition(startRoom)
      const destinationPosition = this.getFeaturePosition(destinationRoom)
      const startDoor = this.findNearestDoor(startLevel, startPosition)
      const destinationDoor = this.findNearestDoor(destinationLevel, destinationPosition)

      if (!startDoor || !destinationDoor) {
        this.addRouteWarning('missingRoomDoors')
      }

      if (startLevel === destinationLevel) {
        this.addPathfindingSegment(startLevel, [
          startPosition,
          startDoor && this.getFeaturePosition(startDoor),
          destinationDoor && this.getFeaturePosition(destinationDoor),
          destinationPosition
        ])
      } else {
        const levels = this.getLevelsBetween(startLevel, destinationLevel)
        const originAnchor = startDoor ? this.getFeaturePosition(startDoor) : startPosition
        const connectorChain = this.findConnectorChain(levels, originAnchor)

        if (!connectorChain) {
          this.addPathfindingSegment(startLevel, [
            startPosition,
            startDoor && this.getFeaturePosition(startDoor)
          ])
          this.addPathfindingSegment(destinationLevel, [
            destinationDoor && this.getFeaturePosition(destinationDoor),
            destinationPosition
          ])
          this.addRouteWarning('missingStartingConnectors')
        } else {
          connectorChain.forEach((connector, index) => {
            const previousConnector = connectorChain[index - 1]
            const nextConnector = connectorChain[index + 1]
            const connectorDoor = this.findNearestDoor(connector.level, connector.position)

            if (index === 0) {
              this.addPathfindingSegment(connector.level, [
                startPosition,
                startDoor && this.getFeaturePosition(startDoor),
                connectorDoor && this.getFeaturePosition(connectorDoor),
                connector.position
              ])
            } else if (index === connectorChain.length - 1) {
              this.addPathfindingSegment(connector.level, [
                connector.position,
                connectorDoor && this.getFeaturePosition(connectorDoor),
                destinationDoor && this.getFeaturePosition(destinationDoor),
                destinationPosition
              ])
            } else {
              const nextConnectorDoor = this.findNearestDoor(connector.level, nextConnector.position)
              this.addPathfindingSegment(connector.level, [
                previousConnector.position,
                connectorDoor && this.getFeaturePosition(connectorDoor),
                nextConnectorDoor && this.getFeaturePosition(nextConnectorDoor),
                nextConnector.position
              ])
            }
          })
        }
      }

      this.selectLevel(String(startLevel - 1))
    },
    clearRoomHighlight() {
      this.searchedRoom = null
      this.roomSearchMessage = ''
      this.refreshPathfindingStyles()
    },
    searchRoom() {
      const query = this.roomSearchQuery.trim().toLocaleLowerCase()
      if (!query) {
        this.roomSearchMessage = this.$t('map.enterRoomSearch')
        return
      }

      const rooms = this.indoorWaysRef.filter(way => way.type === 'room')
      const getSearchValues = (room) => [room.otherTags?.name, room.otherTags?.ref]
        .filter(Boolean)
        .map(value => String(value).trim().toLocaleLowerCase())
      const exactMatch = rooms.find(room => getSearchValues(room).includes(query))
      const matchedRoom = exactMatch || rooms.find(room =>
        getSearchValues(room).some(value => value.includes(query))
      )

      if (!matchedRoom) {
        this.searchedRoom = null
        this.roomSearchMessage = this.$t('map.roomNotFound', { query: this.roomSearchQuery.trim() })
        this.refreshPathfindingStyles()
        return
      }

      this.searchedRoom = matchedRoom
      this.roomSearchMessage = this.$t('map.roomFound', { room: matchedRoom.name, level: matchedRoom.level })
      this.selectLevel(String(matchedRoom.level))
      this.osmMapInstance?.map?.fitBounds(L.latLngBounds(matchedRoom.coordinates), {
        padding: [50, 50],
        maxZoom: 21
      })
    },
    resetView() {
      if (this.isComponentActive && this.osmMapInstance?.map) {
        const center = [55.6887, 12.5783]
        this.osmMapInstance.map.setView(center, 19)
      }
    },
    async loadOSMData() {
      this.isMapLoaded = false
      this.isLoading = true
      this.errorMessage = null

      try {
        if (typeof L === 'undefined' || !L) {
          throw new Error('Leaflet library not loaded')
        }

        const center = [55.6887, 12.5783]

        if (this.osmMapInstance?.map) {
          this.osmMapInstance.map.stop()
          this.osmMapInstance.map.remove()
          this.osmMapInstance = null
        }
        this.indoorLayerGroup = null
        this.pathfindingRouteLayer = null

        this.osmMapInstance = {
          map: L.map('osm-map', {
            center,
            zoom: 19,
            minZoom: 17,
            maxZoom: 22,
            // Floor changes replace marker layers; avoid stale zoom-animation callbacks.
            zoomAnimation: false,
            markerZoomAnimation: false,
            scrollWheelZoom: true,
            touchZoom: true,
            doubleClickZoom: true
          })
        }

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(this.osmMapInstance.map)

        const cachedData = this.getCachedOSMData()
        if (cachedData) {
          this.processOSMData(cachedData.data)
          if (
            cachedData.needsRefresh ||
            Date.now() - cachedData.timestamp > OSM_CACHE_REFRESH_INTERVAL
          ) {
            this.refreshOSMDataInBackground()
          }
        } else {
          const data = await this.fetchIndoorDataRaw()
          this.cacheOSMData(data)
          this.processOSMData(data)
        }

        this.pathfindingRouteLayer = L.layerGroup().addTo(this.osmMapInstance.map)

        this.isMapLoaded = true
      } catch (error) {
        console.error('Error loading OpenStreetMap data:', error)
        if (this.isComponentActive) {
          this.errorMessage = error.message || 'OpenStreetMap data could not be loaded.'
        }
      } finally {
        if (this.isComponentActive) {
          this.isLoading = false
        }
      }
    },
    getCachedOSMData() {
      for (const cacheKey of [OSM_DATA_CACHE_KEY, LEGACY_OSM_DATA_CACHE_KEY]) {
        try {
          const cached = JSON.parse(localStorage.getItem(cacheKey))
          if (
            cached &&
            this.hasRenderableRoomData(cached.data) &&
            Number.isFinite(cached.timestamp) &&
            cached.timestamp <= Date.now()
          ) {
            return {
              ...cached,
              needsRefresh: cacheKey === LEGACY_OSM_DATA_CACHE_KEY
            }
          }
        } catch (error) {
          console.warn(`Could not read cached indoor map data (${cacheKey}):`, error)
        }
      }
      return null
    },
    hasRenderableRoomData(data) {
      if (!Array.isArray(data?.elements)) return false

      const nodeIds = new Set(
        data.elements
          .filter(element => element.type === 'node')
          .map(element => element.id)
      )

      return data.elements.some(element =>
        element.type === 'way' &&
        (element.tags?.indoor === 'room' || element.tags?.indoor === 'area') &&
        Array.isArray(element.nodes) &&
        element.nodes.length >= 3 &&
        element.nodes.every(nodeId => nodeIds.has(nodeId))
      )
    },
    cacheOSMData(data) {
      if (!this.hasRenderableRoomData(data)) {
        console.warn('Not caching an OSM response without renderable room polygons')
        return
      }

      try {
        localStorage.setItem(OSM_DATA_CACHE_KEY, JSON.stringify({
          data,
          timestamp: Date.now()
        }))
      } catch (error) {
        console.warn('Could not cache indoor map data:', error)
      }
    },
    async refreshOSMDataInBackground() {
      try {
        const data = await this.fetchIndoorDataRaw()
        if (!this.isComponentActive) return
        this.cacheOSMData(data)
        this.processOSMData(data)
      } catch (error) {
        if (!this.isComponentActive) return
        console.warn('Overpass refresh failed; keeping cached map data:', error.message)
      }
    },
    async fetchIndoorDataRaw() {
      const overpassQuery = `
        [out:json][timeout:10];

        // Fetch indoor features, stairs, and elevators, including point features
        (
          way["indoor"~"^(room|corridor|area|aisle|hall|stairs|steps|elevator)$"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          way["door"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          way["highway"~"^(steps|elevator)$"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          way["elevator"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          node["door"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          node["indoor"="door"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          node["highway"~"^(steps|elevator)$"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          node["indoor"~"^(stairs|steps|elevator)$"](
            55.6870,12.5760,
            55.6900,12.5800
          );
          node["elevator"](
            55.6870,12.5760,
            55.6900,12.5800
          );
        );

        // Get all nodes for these ways
        (._; >;);

        out body;
      `

      console.log('Querying Overpass API...')

      const endpoints = [
        'https://overpass-api.de/api/interpreter',
        'https://overpass.kumi.systems/api/interpreter',
        'https://overpass.private.coffee/api/interpreter'
      ]
      const requestBody = new URLSearchParams({ data: overpassQuery }).toString()
      const failures = []

      for (const endpoint of endpoints) {
        const controller = new AbortController()
        this.overpassControllers.push(controller)
        const timeoutId = setTimeout(() => controller.abort(), 12000)

        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            body: requestBody,
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'Accept': 'application/json'
            },
            signal: controller.signal
          })

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`)
          }

          const data = await response.json()
          if (!this.hasRenderableRoomData(data)) {
            throw new Error('Overpass returned no renderable room polygons')
          }
          console.log(`Received ${data.elements.length} OSM elements from ${new URL(endpoint).hostname}`)
          return data
        } catch (err) {
          if (!this.isComponentActive) {
            throw err
          }
          const error = err.name === 'AbortError'
            ? new Error('Overpass API timed out after 12 seconds')
            : err
          failures.push(`${new URL(endpoint).hostname}: ${error.message}`)
          console.warn(`Overpass endpoint failed (${endpoint}):`, error.message)
        } finally {
          clearTimeout(timeoutId)
          this.overpassControllers = this.overpassControllers.filter(
            activeController => activeController !== controller
          )
        }
      }

      try {
        const data = await this.fetchOSMMapData()
        console.warn('Using OpenStreetMap API fallback after Overpass failures:', failures.join('; '))
        return data
      } catch (error) {
        throw new Error(
          `Could not load indoor map data. Overpass: ${failures.join('; ')}. ` +
          `OpenStreetMap API fallback: ${error.message}`
        )
      }
    },
    async fetchOSMMapData() {
      const controller = new AbortController()
      this.overpassControllers.push(controller)
      const timeoutId = setTimeout(() => controller.abort(), 20000)

      try {
        const response = await fetch(
          `https://api.openstreetmap.org/api/0.6/map?bbox=${encodeURIComponent(OSM_MAP_BBOX)}`,
          {
            headers: { Accept: 'application/xml' },
            signal: controller.signal
          }
        )
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const xml = new DOMParser().parseFromString(await response.text(), 'application/xml')
        if (xml.getElementsByTagName('parsererror').length) {
          throw new Error('OpenStreetMap API returned invalid XML')
        }

        const readTags = element => Object.fromEntries(
          Array.from(element.getElementsByTagName('tag'), tag => [
            tag.getAttribute('k'),
            tag.getAttribute('v')
          ])
        )
        const elements = [
          ...Array.from(xml.getElementsByTagName('node'), node => ({
            type: 'node',
            id: Number(node.getAttribute('id')),
            lat: Number(node.getAttribute('lat')),
            lon: Number(node.getAttribute('lon')),
            tags: readTags(node)
          })),
          ...Array.from(xml.getElementsByTagName('way'), way => ({
            type: 'way',
            id: Number(way.getAttribute('id')),
            nodes: Array.from(
              way.getElementsByTagName('nd'),
              node => Number(node.getAttribute('ref'))
            ),
            tags: readTags(way)
          }))
        ]
        const data = { elements }
        if (!this.hasRenderableRoomData(data)) {
          throw new Error('OpenStreetMap API returned no renderable room polygons')
        }
        console.log(`Received ${elements.length} OSM elements from the OpenStreetMap API`)
        return data
      } catch (error) {
        if (error.name === 'AbortError') {
          throw new Error('OpenStreetMap API timed out after 20 seconds')
        }
        throw error
      } finally {
        clearTimeout(timeoutId)
        this.overpassControllers = this.overpassControllers.filter(
          activeController => activeController !== controller
        )
      }
    },
    processOSMData(osmData) {
      if (!osmData || !osmData.elements) {
        console.warn('No indoor mapping data found in Overpass response')
        return
      }

      osmData.elements.forEach(element => {
        if (element.type === 'node' && element.lat !== undefined) {
          this.nodeCache[element.id] = { lat: element.lat, lon: element.lon }
        }
      })

      const indoorWaysFound = []
      osmData.elements.forEach(element => {
        const featureType = this.getFeatureType(element.tags || {})
        if (
          element.type === 'node' &&
          ['door', 'steps', 'elevator'].includes(featureType) &&
          element.lat !== undefined
        ) {
          indoorWaysFound.push({
            id: element.id,
            geometry: 'point',
            coordinates: [[element.lat, element.lon]],
            level: parseInt(element.tags.level || '0'),
            name: this.getFeatureName(element.tags, featureType, element.id),
            type: featureType,
            otherTags: { ...element.tags }
          })
        } else if (element.type === 'way' && featureType) {
          const wayNodes = element.nodes || []

          const coords = wayNodes.map(nodeId => {
            const node = this.nodeCache[nodeId]
            if (node) {
              return [node.lat, node.lon]
            }
            console.warn(`Node ${nodeId} not found in cache`)
            return null
          }).filter(coord => coord !== null)

          if ((featureType === 'door' || featureType === 'elevator') && coords.length > 0) {
            const center = coords.reduce(
              ([lat, lon], [nextLat, nextLon]) => [lat + nextLat / coords.length, lon + nextLon / coords.length],
              [0, 0]
            )
            indoorWaysFound.push({
              id: element.id,
              geometry: 'point',
              coordinates: [center],
              level: parseInt(element.tags.level || '0'),
              name: this.getFeatureName(element.tags, featureType, element.id),
              type: featureType,
              otherTags: { ...element.tags }
            })
          } else if (featureType === 'steps' && coords.length >= 2) {
            indoorWaysFound.push({
              id: element.id,
              geometry: 'line',
              coordinates: coords,
              level: parseInt(element.tags.level || '0'),
              name: this.getFeatureName(element.tags, featureType, element.id),
              type: featureType,
              otherTags: { ...element.tags }
            })
          } else if (coords.length >= 3) {
            const isRoomOrArea = element.tags.indoor === 'room' || element.tags.indoor === 'area'
            indoorWaysFound.push({
              id: element.id,
              geometry: 'polygon',
              coordinates: coords,
              level: parseInt(element.tags.level || '0'),
              name: element.tags.name || (
                isRoomOrArea ? element.tags.ref || this.$t('map.unknownRoom') : `${element.tags.indoor} ${element.id}`
              ),
              type: element.tags.indoor,
              otherTags: { ...element.tags }
            })
          } else {
            console.warn(`Way ${element.id} has insufficient nodes (${coords.length}) for an indoor feature`)
          }
        }
      })

      this.indoorWaysRef = indoorWaysFound

     this.store.rooms = indoorWaysFound
  .filter(way =>
    way.type === 'room' ||
    (way.type === 'area' && way.otherTags?.ref)
  )
  .map(way => ({
    id: String(way.id),
    name: way.name,
    level: way.level,
    ref: way.otherTags?.ref
  }))

      const levelsPresent = new Set(indoorWaysFound.map(w => w.level))
      console.log(`Processed ${indoorWaysFound.length} indoor ways from OSM data. Levels present:`, [...levelsPresent].sort((a, b) => a - b))

      this.renderIndoorFeatures()
    },
    getFeatureType(tags) {
      if (tags.door || tags.indoor === 'door') return 'door'
      if (tags.highway === 'steps' || tags.indoor === 'steps' || tags.indoor === 'stairs') return 'steps'
      if (
        tags.highway === 'elevator' ||
        tags.indoor === 'elevator' ||
        (!tags.indoor && tags.elevator && tags.elevator !== 'no')
      ) return 'elevator'
      return tags.indoor || null
    },
    getFeatureName(tags, type, id) {
      if (tags.name) return tags.name
      if (tags.ref) return tags.ref
      if (type === 'room' || type === 'area') return this.$t('map.unknownRoom')
      if (type === 'steps') return this.$t('map.featureTypes.steps')
      if (type === 'elevator') return this.$t('map.featureTypes.elevator')
      return `${this.$t('map.featureTypes.door')} ${id}`
    },
    getFeatureLevels(feature) {
      return String(feature.otherTags?.level || feature.level || 0)
        .split(';')
        .map(value => parseInt(value.trim(), 10))
        .filter(Number.isFinite)
    },
    isFeatureOnLevel(feature, level) {
      // Visual floor labels are offset by +1 from actual OSM level tags.
      // e.g. user selects "-1" → OSM level 0, "0" → OSM level 1, etc.
      const osmLevel = parseInt(level, 10) + 1
      return this.getFeatureLevels(feature).includes(osmLevel)
    },
    renderIndoorFeatures() {
      const map = this.osmMapInstance?.map
      if (!this.isComponentActive || !map || !this.indoorWaysRef.length) return

      map.stop()
      if (this.indoorLayerGroup) map.removeLayer(this.indoorLayerGroup)

      this.indoorLayerGroup = L.layerGroup()
      const visibleWays = this.indoorWaysRef.filter(way => this.isFeatureOnLevel(way, this.currentLevel))

      visibleWays.forEach((way) => this.createIndoorWayLayer(way))

      this.indoorLayerGroup.addTo(map)

      if (visibleWays.length > 0) {
        const bounds = L.latLngBounds(visibleWays.flatMap(way => way.coordinates))
        if (bounds.isValid() && bounds.getSouthWest().lat !== undefined) {
          map.fitBounds(bounds, { padding: [50, 50] })
        }
      }
    },
    updateBuildingDisplayForLevel(level) {
      const map = this.osmMapInstance?.map
      if (!this.isComponentActive || !map || !this.indoorLayerGroup) return

      map.stop()
      this.indoorLayerGroup.clearLayers()

      const totalFeatures = this.indoorWaysRef.length
      const filteredWays = this.indoorWaysRef.filter(way => this.isFeatureOnLevel(way, level))

      console.log(`Level ${level}: showing ${filteredWays.length}/${totalFeatures} features (raw level tags:`, this.indoorWaysRef.slice(0, 5).map(w => w.otherTags?.level ?? w.level), ')')

      filteredWays.forEach((way) => this.createIndoorWayLayer(way))

      if (filteredWays.length > 0) {
        const bounds = L.latLngBounds(filteredWays.flatMap(way => way.coordinates))
        if (bounds.isValid() && bounds.getSouthWest().lat !== undefined) {
          map.fitBounds(bounds, { padding: [50, 50] })
        }
      } else {
        console.warn(`No features found for level ${level} in OSM data.`)
      }
    }
  }
}
</script>

<style scoped>
/* ===== Mobile-First Map Container & Containment ===== */
.osm-map-container {
  position: relative;
  width: 100%;
  overflow: hidden;
}

.map-frame {
  position: relative;
  box-sizing: border-box;
  padding: 8px;
  border: 16px solid var(--smk-accent);
  background-color: var(--smk-surface);
}

.map-wrapper {
  position: relative;
  border-radius: 0;
  overflow: hidden;
  z-index: 10;
  height: calc(100vh - 240px);
}

.level-buttons {
  position: absolute;
  left: 12px;
  bottom: 16px;
  z-index: 1000;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4px;
  padding: 8px;
  border-radius: 0;
  background-color: var(--smk-paper);
  border: 1px solid var(--smk-line);
}

.level-label {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--smk-ink);
  text-align: center;
  letter-spacing: 0.5px;
  padding-right: 6px;
  margin-right: 4px;
  border-right: 2px solid var(--smk-ink);
}

.level-button {
  width: 36px;
  height: 36px !important;
  padding: 0 !important;
  border: 1px solid var(--smk-ink);
  border-radius: 0;
  background-color: var(--smk-paper);
  color: var(--smk-ink);
  font-size: 14px !important;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.15s, color 0.15s;
}

.level-button:hover:not(:disabled),
.level-button.is-selected {
  background-color: var(--smk-ink);
  color: var(--smk-paper);
}

.level-button:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

/* ===== FAB group (right side) ===== */
.fab-stack {
  position: absolute;
  right: 12px;
  bottom: 16px;
  z-index: 1000;
  display: flex;
  flex-direction: row;
  gap: 8px;
}

/* ===== FAB Button (Floating Action Button) ===== */
.fab-button {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background-color: var(--smk-ink);
  color: var(--smk-paper);
  border: 2px solid var(--smk-ink);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.15s ease, border-color 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}

.fab-button:hover {
  background-color: #333;
}

.fab-button:active {
  transform: scale(0.95);
}

/* Active / open state */
.fab-button.is-active {
  background-color: var(--smk-paper);
  color: var(--smk-ink);
  border-color: var(--smk-ink);
}

/* SVG icon sizing */
.fab-button svg {
  pointer-events: none;
  stroke: var(--smk-paper);
}

/* ===== Mobile-First Map Controls ===== */
.map-controls {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  padding: 10px;
  background-color: var(--smk-surface);
  border-radius: 0;
}

.room-search-form {
  display: flex;
  gap: 6px;
  margin-left: auto;
}

.room-search-input {
  width: 220px;
  max-width: 100%;
  padding: 8px;
  border: 1px solid var(--smk-line);
  border-radius: 0;
  font-size: 14px;
}

.room-search-message {
  margin: 0 10px 10px;
}

:deep(.indoor-facility-marker) {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--smk-ink);
  border-radius: 50%;
  background-color: var(--smk-paper);
}

:deep(.indoor-facility-marker img) {
  display: block;
  width: 24px;
  height: 24px;
}

:global(:root[data-theme='dark'] .indoor-facility-marker--steps img),
:global(:root[data-theme='dark'] .indoor-facility-marker--elevator img) {
  filter: invert(1);
}

:global(:root[data-theme='light'] .indoor-facility-marker--steps img),
:global(:root[data-theme='light'] .indoor-facility-marker--elevator img) {
  filter: none;
}

:deep(.indoor-facility-marker--steps) {
  border-color: var(--smk-ink);
}

:deep(.indoor-facility-marker--elevator) {
  border-color: var(--smk-ink);
}

.route-prompt {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1001;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: calc(100% - 32px);
  padding: 10px 14px;
  border-radius: 0;
  background-color: var(--smk-paper);
  border: 1px solid var(--smk-ink);
}

.start-options {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.start-options h3 {
  margin: 0 0 5px;
  font-size: 16px;
  text-align: center;
}

.start-options .btn {
  width: 100%;
  white-space: normal;
  text-align: center;
}

.route-prompt p {
  margin: 0;
  font-weight: 600;
}

.route-prompt-button {
  padding: 5px 9px;
  border: 1px solid var(--smk-ink);
  border-radius: 0;
  background-color: var(--smk-paper);
  color: var(--smk-ink);
  cursor: pointer;
}

.map-display {
  width: 100%;
  height: 100%;
  border: none;
  border-radius: 0;
  overflow: hidden;
}

/* Ensure Leaflet map tiles don't cover FABs */
.map-display .leaflet-container {
  z-index: 1;
}

.map-wrapper :deep(.leaflet-control-zoom a) {
  background-color: var(--smk-paper);
  color: var(--smk-ink);
  border-bottom-color: var(--smk-line);
}

.map-wrapper :deep(.leaflet-control-zoom a:hover) {
  background-color: var(--smk-accent-soft);
  color: var(--smk-ink);
}

.map-display.disabled {
  opacity: 0.5;
  pointer-events: none;
}

/* Loading and error overlays - mobile optimized */
.loading-overlay,
.error-message {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background-color: var(--smk-paper);
  padding: 24px;
  border-radius: 0;
  border: 1px solid var(--smk-ink);
  z-index: 1000;
  max-width: calc(100vw - 48px);
  min-width: 280px;
  text-align: center;
}

.loading-overlay p,
.error-message p {
  margin: 0 0 16px 0;
  font-size: 16px;
  line-height: 1.5;
}

.error-message .btn {
  min-height: 44px;
  padding: 12px 24px;
  font-size: 16px;
}

/* ===== Mobile-First Wayfinding Panel ===== */
.wayfinding-panel {
  margin: 0;
  padding: 16px;
  background-color: var(--smk-surface);
  border-radius: 0;
  border-top: 1px solid var(--smk-line);
}

.wayfinding-panel h3 {
  font-size: 16px;
  font-weight: 600;
  color: var(--smk-ink);
  margin-bottom: 12px;
}

.wayfinding-panel p {
  font-size: 15px;
  line-height: 1.5;
  margin: 8px 0;
}

.route-info {
  margin-top: 12px;
  padding: 12px;
  background-color: var(--smk-surface);
  border-radius: 0;
  border: 1px solid var(--smk-line);
}

.route-info h4 {
  margin: 0 0 8px 0;
  font-size: 15px;
  font-weight: 600;
}

.route-info ul {
  margin: 0;
  padding-left: 20px;
}

.route-info li {
  padding: 6px 0;
  font-size: 14px;
}

/* ===== Drawer Transition Hooks (Vue-managed) ===== */
.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.3s ease;
}

.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}

.scanner-drawer-overlay .drawer-backdrop,
.scanner-drawer-overlay {
  position: fixed;
  inset: 0;
  background-color: rgba(0, 0, 0, 0.5);
  z-index: 9998;
}

.drawer-enter-active .drawer-backdrop,
.drawer-leave-active .drawer-backdrop {
  transition: opacity 0.3s ease;
}

.drawer-enter-from .drawer-backdrop,
.drawer-leave-to .drawer-backdrop {
  opacity: 0;
}

/* Panel - full screen on mobile, slide-in on desktop */
.scanner-drawer-overlay .drawer-panel-inner {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  background-color: var(--smk-paper);
  display: flex;
  flex-direction: column;
  z-index: 9999;
}

.drawer-enter-active .drawer-panel-inner,
.drawer-leave-active .drawer-panel-inner {
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

/* Mobile: slide up from bottom */
.drawer-enter-from .drawer-panel-inner,
.drawer-leave-to .drawer-panel-inner {
  transform: translateY(100%);
}

.drawer-enter-to .drawer-panel-inner,
.drawer-leave-from .drawer-panel-inner {
  transform: translateY(0);
}

/* Drawer header */
.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  background-color: var(--smk-ink);
  color: var(--smk-paper);
  min-height: 56px;
  flex-shrink: 0;
}

.drawer-header h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--smk-paper);
}

.btn-close {
  background: none;
  border: none;
  color: var(--smk-paper);
  font-size: 32px;
  line-height: 1;
  cursor: pointer;
  padding: 8px;
  opacity: 0.7;
  transition: opacity 0.2s;
  min-width: 44px;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-close:hover {
  opacity: 1;
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  min-height: 0;
}

/* ===== Building Info Popup - Mobile Optimized ===== */
.building-info-popup {
  position: absolute;
  bottom: 80px;
  left: 16px;
  right: 16px;
  z-index: 1001;
  background: var(--smk-paper);
  border-radius: 0;
  border: 1px solid var(--smk-ink);
  max-width: calc(100vw - 32px);
  overflow: hidden;
}

.info-popup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  background-color: var(--smk-ink);
  color: var(--smk-paper);
}

.info-popup-header h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  flex: 1;
  color: var(--smk-paper);
}

.info-popup-content {
  padding: 16px;
}

.info-popup-content p {
  margin: 8px 0;
  font-size: 15px;
  line-height: 1.5;
}

/* ===== Fade Transition ===== */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* ===== Slide-up Transition ===== */
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.slide-up-enter-from,
.slide-up-leave-to {
  opacity: 0;
  transform: translateY(20px);
}

.slide-up-enter-to,
.slide-up-leave-from {
  opacity: 1;
  transform: translateY(0);
}

/* ===== Small Mobile (≤400px): Stack controls to avoid overlap ===== */
@media (max-width: 400px) {
  .map-wrapper {
    height: calc(100vh - 260px);
  }

  /* Move floor picker up so it doesn't overlap popup */
  .level-buttons {
    bottom: auto;
    top: 10px;
    left: 10px;
    padding: 5px;
    gap: 3px;
  }

  .level-button {
    width: 28px !important;
    height: 28px !important;
    font-size: 12px !important;
  }

  .level-label {
    font-size: 7px;
    padding-bottom: 3px;
  }

  /* Move FAB stack up to top-right */
  .fab-stack {
    bottom: auto;
    top: 10px;
    right: 10px;
    gap: 6px;
  }

  .fab-button {
    width: 36px;
    height: 36px;
  }

  /* Popup moves above controls */
  .building-info-popup {
    bottom: auto;
    top: 80px;
    left: 10px;
    right: 10px;
    max-width: calc(100vw - 20px);
  }

  /* Route prompt stays at top but doesn't overlap floor picker */
  .route-prompt {
    left: 56px;
    right: 56px;
    transform: none;
    max-width: calc(100% - 112px);
  }

  .route-prompt p {
    font-size: 13px;
  }
}

/* ===== Mobile ≤480px: Compact controls ===== */
@media (max-width: 480px) {
  .map-controls {
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px 8px;
    margin-bottom: 0;
  }

  .map-controls .btn {
    padding: 6px 10px;
    font-size: 12px;
    min-height: 32px;
    white-space: nowrap;
  }

  /* Hide secondary buttons on very small screens */
  .map-controls .btn:nth-child(3) {
    display: none;
  }

  .room-search-form {
    display: none;
  }

  .room-search-message {
    font-size: 12px;
    padding: 4px 8px;
  }

  .wayfinding-panel h3 {
    font-size: 14px;
  }

  .wayfinding-panel p,
  .wayfinding-panel li {
    font-size: 12px;
  }

  .map-wrapper {
    height: calc(100vh - 180px);
  }

  .map-wrapper :deep(.leaflet-control-zoom a) {
    width: 48px;
    height: 48px;
    line-height: 48px;
    font-size: 28px;
  }
}

/* ===== Tablet and Up: Side-by-side Layout ===== */
@media (min-width: 768px) {
  .map-wrapper {
    border-radius: 0;
  }

  .map-controls {
    border-radius: 0;
    margin-bottom: 12px;
  }

  .map-display {
    border: 1px solid var(--smk-line);
    border-radius: 0;
    height: calc(80vh - 120px);
  }

  .wayfinding-panel {
    margin-top: 12px;
    border-radius: 0;
    border: 1px solid var(--smk-line);
  }

  /* Desktop drawer: slide from right */
  .scanner-drawer-overlay .drawer-panel-inner {
    width: 400px;
    max-width: 90vw;
    left: auto;
    right: 0;
  }

  .drawer-enter-active .drawer-panel-inner,
  .drawer-leave-active .drawer-panel-inner {
    transition: transform 0.35s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .drawer-enter-from .drawer-panel-inner {
    transform: translateX(100%);
  }

  .drawer-leave-to .drawer-panel-inner {
    transform: translateX(100%);
  }

  .drawer-enter-to .drawer-panel-inner,
  .drawer-leave-from .drawer-panel-inner {
    transform: translateX(0);
  }

  /* Building info popup - fixed width on desktop */
  .building-info-popup {
    right: auto;
    max-width: 340px;
    bottom: 90px;
    left: 20px;
  }

  /* Larger FABs on desktop */
  .fab-button {
    width: 52px;
    height: 52px;
  }

  .level-button {
    width: 44px !important;
    height: 44px !important;
  }

  .fab-stack {
    bottom: 20px;
    right: 16px;
    gap: 10px;
  }

  .level-buttons {
    bottom: 20px;
    left: 16px;
  }
}

/* ===== Desktop: Larger Screens ===== */
@media (min-width: 1024px) {
  .map-controls {
    padding: 12px 16px;
  }

  .wayfinding-panel {
    padding: 20px;
  }

  .building-info-popup {
    max-width: 360px;
  }
}

/* ===== Small Mobile Optimization ===== */
@media (max-width: 360px) {
  .map-controls {
    flex-direction: row;
    align-items: center;
  }

  .map-controls .btn,
  .map-controls select {
    width: auto;
  }

  .fab-button {
    width: 40px;
    height: 40px;
  }

  .level-button {
    width: 32px !important;
    height: 32px !important;
    font-size: 12px !important;
  }

  .level-buttons {
    padding: 6px;
    gap: 3px;
  }

  .fab-stack {
    gap: 6px;
  }

  .building-info-popup {
    left: 12px;
    right: 12px;
    bottom: 70px;
  }
}
</style>
