import { PrismaService } from "../../core/database/prisma.service";
import { CreateAdminDto } from './dto/create.admin.dto';
import { ChangePersonalDataDto } from './dto/change.personal-data.dto';
export declare class UsersService {
    private prisma;
    constructor(prisma: PrismaService);
    getAllAdmins(): Promise<{
        success: boolean;
        data: {
            id: number;
            first_name: string;
            last_name: string;
            role: import(".prisma/client").$Enums.Role;
            phone: string;
            email: string;
            photo: string | null;
        }[];
    }>;
    createAdmin(payload: CreateAdminDto): Promise<{
        success: boolean;
        message: string;
    }>;
    getUserInfo(userData: {
        id: number;
        role: string;
    }): Promise<{
        success: boolean;
        user: {
            role: string;
            id?: number | undefined;
            phone?: string | undefined;
            email?: string | undefined;
            created_at?: Date | undefined;
            photo?: string | null | undefined;
            full_name?: string | undefined;
        };
        group: any;
    } | {
        success: boolean;
        user: {
            role: string;
            id?: number | undefined;
            first_name?: string | undefined;
            last_name?: string | undefined;
            phone?: string | undefined;
            email?: string | undefined;
            created_at?: Date | undefined;
            photo?: string | null | undefined;
        };
        group?: undefined;
    }>;
    changeUserInfo(userData: {
        id: number;
        role: string;
    }, payload: ChangePersonalDataDto, file?: Express.Multer.File): Promise<{
        success: boolean;
        message: string;
    } | undefined>;
}
