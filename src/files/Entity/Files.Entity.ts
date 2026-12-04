import { Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryGeneratedColumn } from "typeorm";
import { users } from "src/user/Entity/users.entity";
import { Resturant } from "src/resturant/Entity/Resturant.entity";
import { menu } from "src/menu/Entity/menu.entity";
import { RestaurantFileType } from "../Enum/files.Enum";

@Entity("files")
export class Files {
    @PrimaryGeneratedColumn("uuid")
    id!: string;

    @Column({ type: "varchar", length: 255, nullable: false })
    FileName!: string;

    @Column({ type: "varchar", length: 255, nullable: false })
    OriginalName!: string;

    @Column({ type: "varchar", length: 500, nullable: false })
    Path!: string;

    @Column({ type: "bigint", nullable: false })
    Size!: number;

    @CreateDateColumn({ type: "timestamp", nullable: false })
    CreatedAt!: Date;

    @Column({ type: "uuid", nullable: false })
    UploadedByUserId!: string;

    @ManyToOne(() => users, (user) => user.files, {
        nullable: false,
        onDelete: "CASCADE",
    })
    @JoinColumn({ name: "UploadedByUserId" })
    uploadedByUser!: users;

    @Column({ type: "uuid", nullable: true })
    RestaurantId?: string;

    @ManyToOne(() => Resturant, (restaurant) => restaurant.files, {
        nullable: true,
        onDelete: "CASCADE",
    })
    @JoinColumn({ name: "RestaurantId" })
    restaurant?: Resturant;

    @Column({
        type: "enum",
        enum: RestaurantFileType,
        nullable: true,
    })
    restaurantFileType?: RestaurantFileType;

    @Column({ type: "uuid", nullable: true })
    MenuId?: string;

    @Column({ type: "varchar", length: 255, nullable: true })
    publicId?: string | null;

    @Column({ type: "varchar", length: 50, nullable: true })
    resourceType?: string | null;

    @Column({ type: "varchar", length: 32, nullable: true })
    format?: string | null;

    @Column({ type: "int", nullable: true })
    width?: number | null;

    @Column({ type: "int", nullable: true })
    height?: number | null;

    @Column({ type: "varchar", length: 32, nullable: true })
    storageProvider?: string | null;

    @ManyToOne(() => menu, (menu) => menu.images, {
        nullable: true,
        onDelete: "CASCADE",
    })
    @JoinColumn({ name: "MenuId" })
    Menu?: menu;

    @DeleteDateColumn({ nullable: true })
    deletedAt?: Date;
}