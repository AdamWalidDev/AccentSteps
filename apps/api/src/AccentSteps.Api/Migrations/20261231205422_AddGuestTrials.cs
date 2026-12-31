using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddGuestTrials : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "GuestTrials",
                columns: table => new
                {
                    GuestId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Completed = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GuestTrials", x => x.GuestId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_GuestTrials_CreatedAt",
                table: "GuestTrials",
                column: "CreatedAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GuestTrials");
        }
    }
}
