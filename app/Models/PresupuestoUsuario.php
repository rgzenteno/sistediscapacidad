<?php

namespace App\Models;

class PresupuestoUsuario extends BaseModel
{
    protected $table = 'presupuesto_usuario';

    protected $fillable = [
        'id_usuario',
        'id_mes',
        'id_gestion',
        'id_distrito',
        'monto_asignado',
        'entregado_por',
        'fecha_entrega',
        'monto_devuelto',
        'recibido_devolucion_por',
        'fecha_devolucion',
    ];

    protected $casts = [
        'fecha_entrega' => 'datetime',
        'fecha_devolucion' => 'datetime',
    ];

    public function usuario()
    {
        return $this->belongsTo(User::class, 'id_usuario');
    }

    public function mes()
    {
        return $this->belongsTo(Mes::class, 'id_mes');
    }

    public function gestion()
    {
        return $this->belongsTo(Gestion::class, 'id_gestion');
    }

    public function distrito()
    {
        return $this->belongsTo(Distrito::class, 'id_distrito');
    }

    public function entregadoPor()
    {
        return $this->belongsTo(User::class, 'entregado_por');
    }

    public function recibidoDevolucionPor()
    {
        return $this->belongsTo(User::class, 'recibido_devolucion_por');
    }
}
