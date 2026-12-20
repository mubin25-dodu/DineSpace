import { ApiProperty } from "@nestjs/swagger";
import { Files } from "src/files/Entity/Files.Entity";
import { Order } from "src/order/Entity/Order.entity";
import { OrderedItems } from "src/order/Entity/OrdredItems.entity";
import { Resturant } from "src/resturant/Entity/Resturant.entity";
import { Column, DeleteDateColumn, Entity, JoinColumn, ManyToMany, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn } from "typeorm";

@Entity()
export class menu{
    @PrimaryGeneratedColumn('uuid')
    id!:string;

    @Column({ type: 'uuid', nullable: false })
    resturentId!: string;
    
    @Column({type:'varchar' , nullable:false , length:255 })
    itemName!:string;
    
    @Column({type:'decimal' , nullable:false })
    price!:number;

    @Column({type:'decimal' , nullable:true })
    discountPrice?: number | null;

    @Column({type:'varchar' , nullable:true , length:255 })
    description!:string;
    @Column({type:'boolean' , nullable:false , default:true })
    isAvailable!:boolean;
    
    @Column({type:'varchar' , nullable:false , length:255 })
    catagory!:string;

    @OneToMany(() => Files, (file) => file.Menu)
    images?: Files[];

    @ManyToOne(()=> Resturant , (rest)=>rest.menu ,{
        nullable:false,
        onDelete:"CASCADE"
    } )
    @JoinColumn({name:"resturentId"})
    resturent!:Resturant;

    @OneToMany(() => OrderedItems, (orderItem) => orderItem.menu)
    orderItems?: OrderedItems[];

    @DeleteDateColumn({ nullable: true })
    deletedAt?: Date;


}