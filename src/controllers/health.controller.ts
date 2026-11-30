import { Request, Response } from "express";

export function getHealth(req: Request, res: Response): void {
    res.json({
        success: true,
        message: "Live Auction API is running!"
    });
}