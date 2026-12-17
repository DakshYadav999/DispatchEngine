export type Point={
    x:number;
    y:number;
}

export function distance(a:Point,b:Point):number{
    return Math.sqrt((b.x-a.x)*(b.x-a.x)+(b.y-a.y)*(b.y-a.y));
}

export function moveToward(from:Point,to:Point,maxStep:number):Point{
    const d=distance(from,to);
    if (d <= maxStep) {
        return { x: to.x, y: to.y };
    }
    const dx = to.x - from.x;
    const dy = to.y - from.y;

    const directionX=dx/d;
    const directionY=dy/d;

    const movementX=directionX*maxStep;
    const movementY=directionY*maxStep;

    const newX=from.x+movementX;
    const newY=from.y+movementY;

    return {x:newX,y:newY};
    //or just i could have wrote
    // return {
    //     x: from.x + ((to.x - from.x) / d) * maxStep,
    //     y: from.y + ((to.y - from.y) / d) * maxStep
    // };
}
// Follow a list of waypoints by up to maxStep in total. A step left over at a corner carries on
// along the next segment, so speed stays constant. Returns where the driver ends up and the
// waypoints still to visit. Never changes its inputs.
export function moveAlong(
    from: Point,
    route: readonly Point[],
    maxStep: number
): { location: Point; route: Point[] } {
    let location: Point = { x: from.x, y: from.y };
    let budget = maxStep;
    let index = 0;
    while (index < route.length) {
        const next = route[index]!;
        const d = distance(location, next);
        if (d <= budget) {
            location = { x: next.x, y: next.y };
            budget -= d;
            index += 1;
        } else {
            location = moveToward(location, next, budget);
            break;
        }
    }
    return { location, route: route.slice(index).map((p) => ({ x: p.x, y: p.y })) };
} 