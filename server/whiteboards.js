const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Keep the scene opaque to Garage while validating the fields Excalidraw uses to load it.
export function excalidrawScene(value) {
  if (!object(value) || value.type !== 'excalidraw' || !Number.isSafeInteger(value.version) || value.version < 1 ||
      !Array.isArray(value.elements) || value.elements.some(element => !object(element) || typeof element.id !== 'string' || typeof element.type !== 'string') ||
      (value.appState !== undefined && !object(value.appState)) ||
      (value.files !== undefined && !object(value.files))) return null;
  return {
    type: value.type,
    version: value.version,
    ...(typeof value.source === 'string' ? { source: value.source } : {}),
    elements: value.elements,
    appState: value.appState ?? {},
    files: value.files ?? {},
  };
}

export function taskWhiteboardKey(db, vehicleId, taskId) {
  if (!vehicleId || !taskId || vehicleId.length > 128 || taskId.length > 128) return null;
  if (!(db.read('vehicles', []) || []).some(vehicle => vehicle?.id === vehicleId)) return null;
  const board = db.read('boards', {})?.[vehicleId];
  if (!board || !Object.values(board).some(column => Array.isArray(column) && column.some(task => task?.id === taskId))) return null;
  return 'whiteboard:' + JSON.stringify([vehicleId, taskId]);
}
