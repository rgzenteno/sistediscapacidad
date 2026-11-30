<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Aditiva: todas las columnas nuevas son nullable, no se toca el unique
     * existente (id_usuario, id_mes, id_gestion) porque se confirmó que un
     * cajero tiene una única asignación por mes+gestión, solo etiquetada con
     * el distrito que atiende ese mes.
     *
     * Las 3 filas ya existentes en producción quedan con estas columnas en
     * NULL (no hay forma de inferir a qué distrito o fecha de entrega
     * correspondían) — se completan cuando se vuelvan a cargar/editar.
     */
    public function up(): void
    {
        Schema::table('presupuesto_usuario', function (Blueprint $table) {
            $table->unsignedBigInteger('id_distrito')->nullable()->after('id_gestion');
            $table->foreign('id_distrito')
                ->references('id_distrito')
                ->on('distrito')
                ->nullOnDelete();

            $table->foreignId('entregado_por')
                ->nullable()
                ->after('monto_asignado')
                ->constrained('users')
                ->nullOnDelete();
            $table->timestamp('fecha_entrega')->nullable()->after('entregado_por');

            $table->unsignedBigInteger('monto_devuelto')->nullable()->after('fecha_entrega');
            $table->foreignId('recibido_devolucion_por')
                ->nullable()
                ->after('monto_devuelto')
                ->constrained('users')
                ->nullOnDelete();
            $table->timestamp('fecha_devolucion')->nullable()->after('recibido_devolucion_por');

            $table->index('id_distrito');
        });
    }

    public function down(): void
    {
        Schema::table('presupuesto_usuario', function (Blueprint $table) {
            $table->dropForeign(['id_distrito']);
            $table->dropForeign(['entregado_por']);
            $table->dropForeign(['recibido_devolucion_por']);

            $table->dropColumn([
                'id_distrito',
                'entregado_por',
                'fecha_entrega',
                'monto_devuelto',
                'recibido_devolucion_por',
                'fecha_devolucion',
            ]);
        });
    }
};
