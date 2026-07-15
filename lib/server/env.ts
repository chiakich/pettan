// Dev escape hatch: run the whole publish flow against local files instead
// of TiDB/R2. The client-facing API shape is identical in both modes.
export const isLocalMode = () => process.env.PETTAN_LOCAL_MODE === '1'
